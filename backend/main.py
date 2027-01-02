"""The web API."""
from typing import Literal
from uuid import UUID

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from psycopg import OperationalError
from psycopg.types.json import Json
from pydantic import BaseModel, Field

from . import agent, config, dashboard, jobs, resume
from .auth import current_user, dashboard_access, is_admin, signed_in
from .db import connect
from .llm import AIBusyError
from .pricing import cost_usd

app = FastAPI(title="Alumnx AI Assistant", docs_url=None, redoc_url=None, openapi_url=None)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=config.MAX_MESSAGE_CHARS)
    conversation_id: UUID | None = None


class FeedbackRequest(BaseModel):
    rating: Literal["happy", "neutral", "not_happy"]


@app.exception_handler(AIBusyError)
def ai_busy(_request, _error):
    return JSONResponse(
        {"detail": "The AI is busy right now. Please try again in a minute."}, status_code=503
    )


@app.exception_handler(OperationalError)
def database_problem(_request, _error):
    return JSONResponse(
        {"detail": "We can't reach the database right now. Please try again in a minute."},
        status_code=503,
    )


@app.exception_handler(resume.ResumeError)
def resume_problem(_request, error):
    return JSONResponse({"detail": str(error)}, status_code=422)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def public_config():
    """Values the browser needs for sign-in. Both are safe to be public."""
    return {"supabaseUrl": config.SUPABASE_URL, "supabaseKey": config.SUPABASE_PUBLISHABLE_KEY}


def check_owner(db, conversation_id: UUID, user_id: str) -> dict:
    row = db.execute(
        "select id, title from conversations where id = %s and user_id = %s",
        (conversation_id, user_id),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Conversation not found.")
    return row


@app.get("/api/me")
def me(account: dict = Depends(signed_in)):
    with connect() as db:
        return {
            "canOpenDashboard": config.PUBLIC_DASHBOARD or is_admin(account),
            "hasResume": get_profile(db, account["id"]) is not None,
        }


@app.get("/api/conversations")
def list_conversations(user_id: str = Depends(current_user)):
    with connect() as db:
        return db.execute(
            "select c.id, c.title, c.updated_at, last.content as preview from conversations c"
            " left join lateral (select left(content, 80) as content from messages"
            "   where conversation_id = c.id order by id desc limit 1) last on true"
            " where c.user_id = %s order by c.updated_at desc limit 100",
            (user_id,),
        ).fetchall()


@app.get("/api/conversations/{conversation_id}")
def get_conversation(conversation_id: UUID, user_id: str = Depends(current_user)):
    with connect() as db:
        conversation = check_owner(db, conversation_id, user_id)
        messages = db.execute(
            "select m.id, m.role, m.content, m.question_type, m.sources, m.jobs, m.created_at,"
            " f.rating as feedback from messages m"
            " left join feedback f on f.message_id = m.id and f.source = 'human'"
            " where m.conversation_id = %s order by m.id",
            (conversation_id,),
        ).fetchall()
        usage = db.execute(
            "select message_id, stage, model, input_tokens, output_tokens,"
            " cost_usd::float as cost_usd, is_estimate from usage_events"
            " where conversation_id = %s order by id",
            (conversation_id,),
        ).fetchall()
    for message in messages:
        message["usage"] = [row for row in usage if row["message_id"] == message["id"]]
    return {**conversation, "messages": messages}


def get_profile(db, user_id: str) -> dict | None:
    row = db.execute("select profile from resume_profiles where user_id = %s", (user_id,)).fetchone()
    return row["profile"] if row else None


def check_speed(db, user_id: str) -> None:
    recent = db.execute(
        "select count(*) as total from messages m join conversations c on c.id = m.conversation_id"
        " where c.user_id = %s and m.role = 'user' and m.created_at > now() - interval '1 minute'",
        (user_id,),
    ).fetchone()
    if recent["total"] >= config.MESSAGES_PER_MINUTE:
        raise HTTPException(429, "You're sending messages quickly. Please wait a minute.")


def save_exchange(db, user_id: str, conversation_id: UUID | None, text: str, answer: agent.Answer) -> dict:
    """Save the question, the reply and its cost. Returns what the chat screen needs."""
    conversation_id = conversation_id or db.execute(
        "insert into conversations (user_id, title) values (%s, %s) returning id",
        (user_id, text[:60]),
    ).fetchone()["id"]
    db.execute(
        "insert into messages (conversation_id, role, content) values (%s, 'user', %s)",
        (conversation_id, text),
    )
    saved = db.execute(
        "insert into messages (conversation_id, role, content, question_type, sources, jobs)"
        " values (%s, 'assistant', %s, %s, %s, %s) returning id, created_at",
        (conversation_id, answer.text, answer.question_type, Json(answer.sources), Json(answer.jobs)),
    ).fetchone()
    usage = []
    for item in answer.usage:
        cost = cost_usd(item.model, item.input_tokens, item.output_tokens)
        db.execute(
            "insert into usage_events (conversation_id, message_id, stage, model,"
            " input_tokens, output_tokens, cost_usd, is_estimate)"
            " values (%s, %s, %s, %s, %s, %s, %s, %s)",
            (conversation_id, saved["id"], item.stage, item.model,
             item.input_tokens, item.output_tokens, cost, item.is_estimate),
        )
        usage.append({**vars(item), "cost_usd": float(cost)})
    db.execute("update conversations set updated_at = now() where id = %s", (conversation_id,))
    return {
        "conversation_id": conversation_id,
        "message": {
            **saved, "role": "assistant", "content": answer.text, "feedback": None,
            "question_type": answer.question_type, "sources": answer.sources,
            "jobs": answer.jobs, "usage": usage,
        },
    }


@app.post("/api/chat")
def chat(request: ChatRequest, user_id: str = Depends(current_user)):
    text = request.message.strip()
    if not text:
        raise HTTPException(422, "Please type a message.")

    with connect() as db:
        check_speed(db, user_id)
        profile = get_profile(db, user_id)
        history = []
        if request.conversation_id:
            check_owner(db, request.conversation_id, user_id)
            history = db.execute(
                "select role, content from messages where conversation_id = %s"
                " order by id desc limit %s",
                (request.conversation_id, config.HISTORY_MESSAGES),
            ).fetchall()[::-1]

    # No database connection is held while we wait for the AI.
    answer = agent.reply_to(text, history, profile)
    with connect() as db:
        return save_exchange(db, user_id, request.conversation_id, text, answer)


@app.post("/api/resume")
def upload_resume(
    file: UploadFile = File(),
    conversation_id: UUID | None = Form(default=None),
    user_id: str = Depends(current_user),
):
    """Read a resume, save its key details and reply with matching jobs."""
    data = file.file.read(resume.MAX_FILE_BYTES + 1)
    if len(data) > resume.MAX_FILE_BYTES:
        raise HTTPException(413, "That file is too large. Please upload one under 4 MB.")
    with connect() as db:
        check_speed(db, user_id)
        if conversation_id:
            check_owner(db, conversation_id, user_id)

    text = resume.read_text(file.filename or "", data)
    profile, profile_usage = resume.build_profile(text)
    answer = agent.Answer(question_type="jobs", usage=[profile_usage])
    try:
        answer.text, answer.jobs, usage = jobs.recommend(
            "I just uploaded my resume. Find jobs that suit me.", profile, {}, text
        )
        answer.usage += usage
    except jobs.JobsUnavailableError:
        answer.text = (
            "I've read your resume, but the Alumnx Jobs portal isn't responding right now. "
            "In a minute, ask me to find jobs for you. You won't need to upload it again."
        )

    with connect() as db:
        db.execute(
            "insert into resume_profiles (user_id, profile) values (%s, %s)"
            " on conflict (user_id) do update set profile = excluded.profile, updated_at = now()",
            (user_id, Json(profile)),
        )
        return save_exchange(db, user_id, conversation_id, "Uploaded my resume", answer)


@app.delete("/api/resume")
def delete_resume(user_id: str = Depends(current_user)):
    with connect() as db:
        db.execute("delete from resume_profiles where user_id = %s", (user_id,))
    return {"hasResume": False}


@app.get("/api/dashboard", dependencies=[Depends(dashboard_access)])
def get_dashboard(days: int = Query(default=7, ge=1, le=30)):
    with connect() as db:
        return dashboard.summary(db, days, show_titles=not config.PUBLIC_DASHBOARD)


@app.post("/api/dashboard/sentiment", dependencies=[Depends(dashboard_access)])
def update_sentiment():
    """Judge the sentiment of chats whose users gave no feedback."""
    return {"evaluated": dashboard.evaluate_sentiment()}


@app.put("/api/messages/{message_id}/feedback")
def save_feedback(message_id: int, request: FeedbackRequest, user_id: str = Depends(current_user)):
    with connect() as db:
        row = db.execute(
            "select m.conversation_id from messages m join conversations c on c.id = m.conversation_id"
            " where m.id = %s and m.role = 'assistant' and c.user_id = %s",
            (message_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Message not found.")
        db.execute(
            "insert into feedback (conversation_id, message_id, source, rating)"
            " values (%s, %s, 'human', %s)"
            " on conflict (message_id) where source = 'human'"
            " do update set rating = excluded.rating, created_at = now()",
            (row["conversation_id"], message_id, request.rating),
        )
    return {"rating": request.rating}
