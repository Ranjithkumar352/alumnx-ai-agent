# Alumnx AI Assistant

A WhatsApp-style chat agent for Alumnx AI Labs. It:

- answers questions from the Alumnx Knowledge Base and says so when it doesn't know
- reads a resume (PDF or Word) and recommends ranked jobs from the Alumnx Jobs portal through MCP
- remembers past chats and shows the tokens and cost of every reply
- gives the Alumnx team a dashboard of question types, sentiment, feedback and cost

**Live app:** https://alumnx-ai-agent-pearl.vercel.app

**Dashboard:** https://alumnx-ai-agent-pearl.vercel.app/admin

Both open without a login.

## How it works

![Architecture and process flow](docs/architecture.png)

1. The user sends a message from the React chat screen.
2. Gemini 3.1 Flash-Lite reads it with the system prompt and chooses a tool: `search_knowledge_base`, `search_jobs_by_keyword` or `search_jobs_by_resume`.
3. The search looks for matches by meaning (pgvector) and by exact words (Postgres full-text search), joins both lists by rank, and returns the best 5 chunks.
4. Gemini writes the answer from those chunks only. If the answer is not there, it says so.
5. The reply, its sources, and the tokens and cost of each stage are saved.

An uploaded resume skips step 2, because there is nothing to choose: it goes straight to resume reading, job search and ranking.

| Folder | What is inside |
|---|---|
| `backend/agent.py` | System prompt, tools and the agent loop |
| `backend/knowledge.py` | Chunking and search |
| `backend/resume.py` | Resume reading and contact detail removal |
| `backend/jobs.py` | Job search through MCP, ranking and reasons |
| `backend/dashboard.py` | Dashboard numbers and AI sentiment |
| `backend/llm.py`, `pricing.py` | Gemini calls, token counts and cost |
| `backend/main.py`, `auth.py`, `db.py` | Web API, sign-in check, database |
| `frontend/src` | Chat and sign-in screens |
| `db/schema.sql` | Database tables |
| `kb/knowledge_base.md` | The Knowledge Base text |
| `scripts` | Load the Knowledge Base, test the search |

### How jobs are ranked

The portal's results are not shown as they come. The app searches with the resume and with each target role, removes duplicates, then scores every job out of 100 in code:

| Points | Based on |
|---|---|
| 30 | Skills listed for the job that the user has |
| 25 | Job title compared with the user's target roles |
| 25 | Experience asked for, compared with the user's |
| 20 | Preferred city, remote, or same country |

Jobs asking for 3 or more extra years are hidden. Management roles, senior titles for people with under 3 years, jobs abroad, and jobs whose title names a skill the user lacks (such as a Java job for a Python developer) are moved down. Gemini only writes the short reason for each match. The portal's resume search lists skills but not the work mode, and its keyword search does the opposite, so the app combines both. The matched and missing skills on each card come from the portal's list, not from Gemini.

### How sentiment works

Users can rate a reply Happy, Neutral or Not happy (**Human Provided**). When the dashboard opens, one AI call judges up to 12 chats that have no rating (**AI Evaluated**). A user's rating always replaces the AI's.

## Main decisions

- **Chunks follow the document's headings.** Tables stay whole, so a fee is never separated from its plan. Each curriculum week is its own chunk.
- **pgvector instead of a separate vector database.** There are about 50 chunks, and Postgres already stores the chats.
- **`gemini-embedding-001`.** It embeds many chunks in one call, which suits the limit of 30 requests a minute.
- **The browser never touches the tables.** Row Level Security is on with no public access. Only the backend reads data, and it checks who owns each chat.

- **No login, but still private.** Each visitor gets a guest account automatically, so chats are saved and nobody can open another person's. Signing in is optional. The dashboard is public for the judges, so it shows topics and numbers, never what users wrote.
- **Resumes are never stored.** The file is read in memory. Emails, phone numbers and links are removed before the text goes to the AI or the jobs portal. Only key details are saved, and the user can delete them.
- **`post_job` cannot be called.** The code allows only the two search tools.

## Test results

- **Search:** the right Knowledge Base text was in the top 5 chunks for 31 of 31 sample questions. Keyword search alone found 20 of the first 26.
- **Answers:** 10 of 10 sample answers had the right facts, including questions the Knowledge Base cannot answer.
- **Cost:** 11 real questions cost about Rs 0.82 in total, or Rs 0.07 each.

**A bug this caught:** the agent added "Alumnx AI Labs" to its searches, which matched every "About Alumnx AI Labs" heading and hid the fee table. The search now ignores the company name, and the tests include such questions.

## Known limits

- A chat remembers its last 10 messages, plus the saved resume details.
- Scanned (image-only) resumes cannot be read.
- AI sentiment updates when someone opens the dashboard.

## Run it on your computer

You need Python 3.11+, Node.js 22+ and a free Supabase project.

1. In Supabase, open **SQL Editor**, paste `db/schema.sql` and run it.
2. In Supabase **Authentication** settings, allow anonymous sign-ins (every visitor starts as a guest).
3. Copy `.env.example` to `.env` and fill in the values.
4. Install and load the Knowledge Base (Windows commands):

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python -m scripts.load_kb
python -m scripts.check_search
python -m scripts.check_answers
python -m scripts.check_jobs
```

5. Start the backend: `uvicorn backend.main:app --port 8001`
6. In a second terminal, start the chat screen:

```
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

The dashboard is at http://localhost:5173/admin. To limit it to your team, set `PUBLIC_DASHBOARD=false`, put their emails in `ADMIN_EMAILS` and create those accounts in the app.

If your database was created before job matching was added, run `db/update_2.sql` once.
