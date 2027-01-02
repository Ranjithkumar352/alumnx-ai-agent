import { useEffect, useState } from "react";
import { api } from "./api.js";
import { RATINGS, STAGES } from "./Message.jsx";

const QUESTION_TYPES = {
  programs_and_fees: "Programs and fees",
  curriculum: "Curriculum",
  careers: "AI careers",
  talent_hunt: "FDE Talent Hunt",
  company_and_founder: "Company and founder",
  success_stories: "Success stories",
  jobs: "Jobs and resumes",
  other: "Other Alumnx questions",
  greeting_or_off_topic: "Greetings and off-topic",
};
const RATING_COLORS = { happy: "#0aac23", neutral: "#a3aaa8", not_happy: "#dc3c3d" };
const SOURCES = {
  human: { name: "Human Provided", note: "Replies the user rated" },
  ai: { name: "AI Evaluated", note: "Chats with no user rating, judged by AI" },
};
const RUPEES_PER_DOLLAR = 94;

const whole = (number) => Number(number).toLocaleString("en-IN");
const dollars = (usd) => `$${usd.toFixed(4)}`;
const shortDay = (day) =>
  new Date(`${day}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function Card({ title, note, children, className = "" }) {
  return (
    <section className={`rounded-xl border border-black/10 bg-white p-5 ${className}`}>
      <h2 className="text-lg font-bold">{title}</h2>
      {note && <p className="text-sm text-muted">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Total({ label, value, note }) {
  return (
    <div className="rounded-xl border border-black/10 bg-white p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      <p className="text-sm text-muted">{note}</p>
    </div>
  );
}

const Empty = () => <p className="text-muted">Nothing in this period yet.</p>;

function QuestionTypes({ rows }) {
  if (!rows.length) return <Empty />;
  const most = Math.max(...rows.map((row) => row.total));
  const all = rows.reduce((sum, row) => sum + row.total, 0);
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.name} title={`${row.total} of ${all} questions`}>
          <p className="flex justify-between gap-3 text-sm">
            <span>{QUESTION_TYPES[row.name] ?? row.name}</span>
            <span className="tabular-nums">{row.total} ({Math.round((100 * row.total) / all)}%)</span>
          </p>
          <div className="mt-1 h-3 rounded-r bg-brand" style={{ width: `${(100 * row.total) / most}%` }} />
        </li>
      ))}
    </ul>
  );
}

function Feedback({ rows }) {
  return (
    <div className="space-y-6">
      {Object.entries(SOURCES).map(([source, { name, note }]) => {
        const count = (rating) => rows.find((r) => r.source === source && r.rating === rating)?.total ?? 0;
        const all = RATINGS.reduce((sum, [rating]) => sum + count(rating), 0);
        return (
          <div key={source}>
            <h3 className="font-semibold">{name} <span className="font-normal text-muted">({all})</span></h3>
            <p className="text-sm text-muted">{note}</p>
            {all === 0 ? <p className="mt-2 text-sm text-muted">None in this period yet.</p> : (
              <>
                <div className="mt-2 flex h-4 gap-0.5 overflow-hidden rounded" aria-hidden="true">
                  {RATINGS.filter(([rating]) => count(rating)).map(([rating, , label]) => (
                    <div key={rating} title={`${label}: ${count(rating)} of ${all}`}
                      style={{ flexGrow: count(rating), background: RATING_COLORS[rating] }} />
                  ))}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {RATINGS.map(([rating, face, label]) => (
                    <li key={rating} className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm" style={{ background: RATING_COLORS[rating] }} aria-hidden="true" />
                      {face} {label}: {count(rating)} ({Math.round((100 * count(rating)) / all)}%)
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DailyCost({ rows }) {
  const most = Math.max(...rows.map((row) => row.cost_usd));
  if (!most) return <Empty />;
  const every = Math.ceil(rows.length / 7); // label at most about 7 days
  return (
    <div>
      <p className="text-sm text-muted">Highest day: {dollars(most)}</p>
      <div className="mt-2 flex h-36 items-end gap-0.5 border-b border-[#c2c2c2]">
        {rows.map((row) => {
          const label = `${shortDay(row.day)}: ${dollars(row.cost_usd)}, ${whole(row.tokens)} tokens`;
          return (
            <div key={row.day} tabIndex={0} role="img" aria-label={label}
              className="group relative flex h-full flex-1 items-end justify-center">
              <div className="w-full max-w-10 rounded-t bg-brand group-hover:bg-brand-dark"
                style={{ height: `${(100 * row.cost_usd) / most}%` }} />
              <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-40 rounded bg-ink px-2 py-1 text-xs text-white group-hover:block group-focus:block">
                {label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-0.5 text-xs text-muted" aria-hidden="true">
        {rows.map((row, i) => (
          <span key={row.day} className="flex w-0 flex-1 justify-center whitespace-nowrap">
            {i % every === 0 && shortDay(row.day)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stages({ rows }) {
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-muted">
          <tr className="border-b border-black/10">
            <th className="py-2 pr-3 font-medium">Stage</th>
            <th className="py-2 pr-3 text-right font-medium">Input</th>
            <th className="py-2 pr-3 text-right font-medium">Output</th>
            <th className="py-2 text-right font-medium">Cost</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-black/5">
              <td className="py-2 pr-3">{STAGES[row.name] ?? row.name}</td>
              <td className="py-2 pr-3 text-right">{whole(row.input_tokens)}</td>
              <td className="py-2 pr-3 text-right">{whole(row.output_tokens)}</td>
              <td className="py-2 text-right">{dollars(row.cost_usd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chats({ rows }) {
  if (!rows.length) return <Empty />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-160 text-left text-sm tabular-nums">
        <thead className="text-muted">
          <tr className="border-b border-black/10">
            <th className="py-2 pr-3 font-medium">Chat</th>
            <th className="py-2 pr-3 font-medium">Main topic</th>
            <th className="py-2 pr-3 font-medium">Last active</th>
            <th className="py-2 pr-3 text-right font-medium">Questions</th>
            <th className="py-2 pr-3 text-right font-medium">Tokens</th>
            <th className="py-2 pr-3 text-right font-medium">Cost</th>
            <th className="py-2 pr-3 font-medium">Sentiment</th>
            <th className="py-2 font-medium">Source</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const rating = RATINGS.find(([value]) => value === row.rating);
            return (
              <tr key={row.id} className="border-b border-black/5">
                <td className="max-w-64 truncate py-2 pr-3" title={row.title}>{row.title ?? `Chat ${row.id}`}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{QUESTION_TYPES[row.topic] ?? row.topic}</td>
                <td className="py-2 pr-3 whitespace-nowrap">
                  {new Date(row.updated_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </td>
                <td className="py-2 pr-3 text-right">{row.questions}</td>
                <td className="py-2 pr-3 text-right">{whole(row.tokens)}</td>
                <td className="py-2 pr-3 text-right">{dollars(row.cost_usd)}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{rating ? `${rating[1]} ${rating[2]}` : "Not checked yet"}</td>
                <td className="py-2 whitespace-nowrap">
                  {row.source && (
                    <span className={`rounded-full px-2 py-0.5 ${row.source === "human" ? "bg-brand text-white" : "border border-dashed border-muted"}`}>
                      {SOURCES[row.source].name}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Dashboard() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let current = true;
    api(`/dashboard?days=${days}`)
      .then((next) => { if (current) { setData(next); setError(""); } })
      .catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [days, checking]); // loads again after the sentiment check

  useEffect(() => {
    api("/dashboard/sentiment", { method: "POST" })
      .catch((err) => setError(`Could not update AI sentiment. ${err.message}`))
      .finally(() => setChecking(false));
  }, []);

  const totals = data?.totals;
  return (
    <div className="h-dvh overflow-y-auto bg-[#f6f4ef]">
      <header className="bg-brand text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <a href="/" className="font-medium underline">Back to chat</a>
          <h1 className="flex-1 text-lg font-bold">Dashboard</h1>
          <label className="text-sm">
            Period{" "}
            <select value={days} onChange={(event) => setDays(Number(event.target.value))}
              className="ml-1 rounded-lg bg-white px-2 py-1.5 text-ink">
              <option value={1}>Today</option>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </label>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-4 p-4">
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-red-800 empty:hidden">{error}</p>
        <p role="status" className="text-sm text-muted empty:hidden">
          {checking ? "AI is judging chats without feedback. This page will update." : ""}
        </p>
        {!data && !error && <p className="text-muted">Loading...</p>}
        {data && (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Total label="Chats" value={whole(totals.chats)} note="Active in this period" />
              <Total label="Questions" value={whole(totals.questions)} note="Messages from users" />
              <Total label="Tokens" value={whole(Number(totals.input_tokens) + Number(totals.output_tokens))}
                note={`${whole(totals.input_tokens)} input, ${whole(totals.output_tokens)} output`} />
              <Total label="Estimated cost" value={dollars(totals.cost_usd)}
                note={`About ₹${(totals.cost_usd * RUPEES_PER_DOLLAR).toFixed(2)} at ₹${RUPEES_PER_DOLLAR} per dollar`} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="What users ask about"><QuestionTypes rows={data.questionTypes} /></Card>
              <Card title="User satisfaction"><Feedback rows={data.feedback} /></Card>
              <Card title="Cost per day"><DailyCost rows={data.daily} /></Card>
              <Card title="Tokens and cost by stage"><Stages rows={data.stages} /></Card>
            </div>
            <Card title="Chats" note="Totals for the whole chat. A user's own rating always replaces the AI's. Messages are hidden here to protect users."><Chats rows={data.chats} /></Card>
          </>
        )}
      </main>
    </div>
  );
}
