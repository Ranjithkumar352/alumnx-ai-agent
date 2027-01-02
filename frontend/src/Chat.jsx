import { useEffect, useRef, useState } from "react";
import { api, getSupabase } from "./api.js";
import Message, { money, total } from "./Message.jsx";

const SUGGESTIONS = [
  "What is the fee for the AI FDE Accelerator?",
  "Do you have weekend classes?",
  "How should a fresher start in AI?",
  "Find AI Engineer jobs in Bengaluru",
];

function shortTime(value) {
  const date = new Date(value);
  const isToday = date.toDateString() === new Date().toDateString();
  return isToday
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function Chat({ user, onSignIn }) {
  const [conversations, setConversations] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showList, setShowList] = useState(true); // phones show the list or the chat
  const [hasResume, setHasResume] = useState(false);
  const [canOpenDashboard, setCanOpenDashboard] = useState(false);
  const fileInput = useRef(null);
  const list = useRef(null);
  const area = useRef(null);
  const view = useRef(0); // changes when another chat opens, so late replies are ignored

  const refreshList = () =>
    api("/conversations").then(setConversations).catch((err) => setError(err.message));

  useEffect(() => {
    refreshList();
    api("/me").then((me) => {
      setHasResume(me.hasResume);
      setCanOpenDashboard(me.canOpenDashboard);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    // While waiting, show the newest message. After a reply, show it from the question down.
    const question = list.current.children[messages.length - 2];
    area.current.scrollTop = sending || !question ? area.current.scrollHeight : question.offsetTop - 16;
  }, [messages.length, sending]);

  function newChat() {
    view.current += 1;
    setOpenId(null);
    setMessages([]);
    setError("");
    setLoading(false);
    setSending(false);
    setShowList(false);
  }

  async function openChat(id) {
    newChat();
    const current = view.current;
    setOpenId(id);
    setLoading(true);
    try {
      const chat = await api(`/conversations/${id}`);
      if (view.current === current) setMessages(chat.messages);
    } catch (err) {
      if (view.current === current) setError(err.message);
    } finally {
      if (view.current === current) setLoading(false);
    }
  }

  // Shows the user's message at once, then adds the reply. Returns false if it failed.
  async function exchange(content, request) {
    const current = view.current;
    const pending = { id: `new-${Date.now()}`, role: "user", content, created_at: new Date() };
    setMessages((list) => [...list, pending]);
    setError("");
    setSending(true);
    setShowList(false);
    try {
      const reply = await request();
      if (view.current === current) {
        setOpenId(reply.conversation_id);
        setMessages((list) => [...list, reply.message]);
      }
      refreshList();
      return true;
    } catch (err) {
      if (view.current === current) {
        setMessages((list) => list.filter((item) => item.id !== pending.id));
        setError(err.message);
      }
      return false;
    } finally {
      if (view.current === current) setSending(false);
    }
  }

  async function send(text) {
    const message = text.trim();
    if (!message || sending || loading) return;
    const current = view.current;
    setDraft("");
    const sent = await exchange(message, () =>
      api("/chat", { method: "POST", body: { message, ...(openId && { conversation_id: openId }) } }),
    );
    if (!sent && view.current === current) setDraft(message); // so nothing has to be typed again
  }

  async function uploadResume(event) {
    const file = event.target.files[0];
    event.target.value = ""; // lets the same file be chosen again
    if (!file) return;
    if (!/\.(pdf|docx)$/i.test(file.name)) return setError("Please choose a PDF or Word (.docx) file.");
    if (file.size > 4_000_000) return setError("That file is too large. Please choose one under 4 MB.");
    const body = new FormData();
    body.append("file", file);
    if (openId) body.append("conversation_id", openId);
    if (await exchange("Uploaded my resume", () => api("/resume", { method: "POST", body }))) setHasResume(true);
  }

  async function forgetResume() {
    if (!window.confirm("Delete the saved details from your resume?")) return;
    try {
      await api("/resume", { method: "DELETE" });
      setHasResume(false);
    } catch (err) {
      setError(err.message);
    }
  }

  async function rate(id, rating) {
    const before = messages.find((item) => item.id === id)?.feedback;
    const show = (value) =>
      setMessages((list) => list.map((item) => (item.id === id ? { ...item, feedback: value } : item)));
    show(rating);
    try {
      await api(`/messages/${id}/feedback`, { method: "PUT", body: { rating } });
    } catch (err) {
      show(before);
      setError(err.message);
    }
  }

  async function signOut() {
    const supabase = await getSupabase();
    await supabase.auth.signOut();
  }

  const usage = messages.flatMap((item) => item.usage ?? []);
  const title = conversations.find((item) => item.id === openId)?.title;

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <aside className={`${showList ? "flex" : "hidden"} w-full flex-col border-r border-black/10 bg-white md:flex md:w-80 md:shrink-0`}>
        <header className="flex min-h-16 items-center justify-between bg-brand px-4 py-3 text-white">
          <h1 className="text-lg font-bold">Alumnx AI Assistant</h1>
          {canOpenDashboard && (
            <a href="/admin" className="font-medium underline">Dashboard</a>
          )}
        </header>
        <button type="button" onClick={newChat}
          className="m-3 rounded-lg bg-brand/10 py-2.5 font-semibold text-brand hover:bg-brand/15">
          New chat
        </button>
        <nav aria-label="Past chats" className="min-h-0 flex-1 overflow-y-auto">
          {conversations.length === 0 && <p className="px-4 text-muted">Your past chats will appear here.</p>}
          {conversations.map((item) => (
            <button key={item.id} type="button" onClick={() => openChat(item.id)}
              aria-current={item.id === openId ? "true" : undefined}
              className="block w-full border-b border-black/5 px-4 py-3 text-left hover:bg-black/5 aria-[current]:bg-brand/10">
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                <span className="shrink-0 text-xs text-muted">{shortTime(item.updated_at)}</span>
              </span>
              <span className="block truncate text-sm text-muted">{item.preview?.replaceAll("**", "")}</span>
            </button>
          ))}
        </nav>
        {hasResume && (
          <p className="flex justify-between gap-3 border-t border-black/10 px-4 pt-3 text-sm text-muted">
            Resume details saved
            <button type="button" onClick={forgetResume} className="font-medium text-brand underline">Delete</button>
          </p>
        )}
        <footer className="flex items-center justify-between gap-3 border-t border-black/10 px-4 py-3 text-sm">
          <span className="truncate text-muted">{user.email || "Guest"}</span>
          <button type="button" onClick={user.is_anonymous ? onSignIn : signOut}
            className="shrink-0 font-medium text-brand underline">
            {user.is_anonymous ? "Sign in" : "Sign out"}
          </button>
        </footer>
      </aside>

      <main className={`${showList ? "hidden" : "flex"} min-w-0 flex-1 flex-col md:flex`}>
        <header className="flex min-h-16 items-center gap-3 bg-brand px-4 py-2 text-white">
          <button type="button" onClick={() => setShowList(true)} className="font-medium underline md:hidden">Chats</button>
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-lg font-bold text-brand">A</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold">{title ?? "New chat"}</h2>
            <p className="text-sm">{sending ? "typing..." : "online"}</p>
          </div>
          {usage.length > 0 && (
            <p className="shrink-0 text-right text-sm tabular-nums">
              <span className="hidden sm:inline">
                This chat: {(total(usage, "input_tokens") + total(usage, "output_tokens")).toLocaleString()} tokens,{" "}
              </span>
              {money(total(usage, "cost_usd"))}
            </p>
          )}
        </header>

        <div ref={area} className="chat-paper relative min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-8">
          {loading && <p className="text-center text-muted">Loading chat...</p>}
          {!loading && messages.length === 0 && (
            <div className="mx-auto mt-6 max-w-md rounded-2xl bg-white p-5 shadow-sm">
              <h3 className="text-lg font-bold">Hi! What would you like to know?</h3>
              <p className="mt-1 text-muted">I answer from the Alumnx AI Labs Knowledge Base, and I can find jobs on the Alumnx Jobs portal.</p>
              <div className="mt-4 space-y-2">
                <button type="button" onClick={() => fileInput.current.click()}
                  className="block w-full rounded-lg bg-brand px-3 py-2.5 text-left font-semibold text-white hover:bg-brand-dark">
                  Upload my resume and find matching jobs
                </button>
                {SUGGESTIONS.map((question) => (
                  <button key={question} type="button" onClick={() => send(question)}
                    className="block w-full rounded-lg border border-black/15 px-3 py-2.5 text-left hover:border-brand hover:bg-brand/5">
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ol ref={list} aria-live="polite" className="mx-auto max-w-3xl space-y-3">
            {messages.map((item, i) => (
              <Message key={item.id} message={item} answered={i < messages.length - 1} onRate={rate} />
            ))}
          </ol>
          {sending && (
            <div className="mx-auto mt-3 max-w-3xl">
              <p role="status" className="inline-flex gap-1 rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
                <span className="sr-only">Assistant is typing</span>
                {[0, 0.2, 0.4].map((delay) => (
                  <span key={delay} style={{ animationDelay: `${delay}s` }} className="typing-dot size-2 rounded-full bg-muted" />
                ))}
              </p>
            </div>
          )}
        </div>

        <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-800 empty:hidden">{error}</p>
        <form onSubmit={(event) => { event.preventDefault(); send(draft); }}
          className="flex items-end gap-2 bg-[#f4f1ea] p-3">
          <input ref={fileInput} type="file" hidden onChange={uploadResume}
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
          <button type="button" disabled={sending || loading} onClick={() => fileInput.current.click()}
            aria-label="Attach resume (PDF or Word)" title="Attach resume (PDF or Word)"
            className="rounded-full p-2.5 text-brand hover:bg-black/5 disabled:opacity-50">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m20 11-8.5 8.5a5.5 5.5 0 0 1-7.8-7.8L12.5 3a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6L14 6.7" />
            </svg>
          </button>
          <label htmlFor="draft" className="sr-only">Message</label>
          <textarea id="draft" rows={1} maxLength={2000} placeholder="Type a message" value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(draft);
              }
            }}
            className="field-sizing-content max-h-36 min-w-0 flex-1 resize-none rounded-2xl border border-black/15 bg-white px-4 py-2.5" />
          <button disabled={sending || loading || !draft.trim()}
            className="rounded-full bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
            Send
          </button>
        </form>
      </main>
    </div>
  );
}
