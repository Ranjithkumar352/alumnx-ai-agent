import { useState } from "react";

export const RATINGS = [
  ["happy", "😊", "Happy"],
  ["neutral", "😐", "Neutral"],
  ["not_happy", "🙁", "Not happy"],
];
export const STAGES = {
  route: "Choosing a tool",
  search: "Searching",
  answer: "Writing the answer",
  read_resume: "Reading the resume",
  explain_jobs: "Explaining jobs",
  sentiment: "Judging sentiment",
};

export const money = (usd) => `$${usd.toFixed(6)}`;
export const total = (usage, field) => usage.reduce((sum, row) => sum + row[field], 0);

function bold(text) {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function FormattedText({ text }) {
  return text.split("\n").map((line, i) => {
    const bullet = line.match(/^\s*[-*•] (.*)/);
    if (bullet) {
      return (
        <p key={i} className="flex gap-2 pl-1">
          <span aria-hidden="true">•</span>
          <span>{bold(bullet[1])}</span>
        </p>
      );
    }
    return line.trim() ? <p key={i}>{bold(line)}</p> : <div key={i} className="h-2" />;
  });
}

function Ticks({ answered }) {
  return (
    <svg width="18" height="11" viewBox="0 0 18 11" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
      stroke={answered ? "#1d8fd1" : "currentColor"} role="img" aria-label={answered ? "Answered" : "Sent"}>
      <path d="m1 6 3.5 3.5L11.5 1.5" />
      {answered && <path d="m8 9 .5.5L16 1.5" />}
    </svg>
  );
}

function JobCard({ job }) {
  const details = [job.company, job.location?.replaceAll(" | ", ", "), job.mode, job.experience].filter(Boolean);
  return (
    <li className="rounded-xl border border-black/10 bg-white p-3.5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{job.title}</h3>
        {job.score != null && (
          <span className="shrink-0 rounded-full bg-brand/10 px-2.5 py-0.5 text-sm font-semibold text-brand tabular-nums">
            {job.score}/100 fit
          </span>
        )}
      </div>
      <p className="text-sm text-muted">{details.join(", ")}</p>
      {job.why && <p className="mt-2">{job.why}</p>}
      {job.matched_skills?.length > 0 && (
        <p className="mt-1 text-sm"><span className="text-muted">You have:</span> {job.matched_skills.join(", ")}</p>
      )}
      {job.missing_skills?.length > 0 && (
        <p className="mt-1 text-sm"><span className="text-muted">Skills to build:</span> {job.missing_skills.join(", ")}</p>
      )}
      <a href={job.link} target="_blank" rel="noreferrer"
        className="mt-2.5 inline-block rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
        View job<span className="sr-only">: {job.title} (opens in a new tab)</span>
      </a>
    </li>
  );
}

export default function Message({ message, answered, onRate }) {
  const [showDetails, setShowDetails] = useState(false);
  const mine = message.role === "user";
  const usage = message.usage ?? [];
  const time = new Date(message.created_at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <li className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-3.5 py-2 shadow-sm sm:max-w-[75%] ${
          mine ? "rounded-tr-sm bg-mine" : "rounded-tl-sm bg-white"
        }`}
      >
        <span className="sr-only">{mine ? "You:" : "Assistant:"}</span>
        <div className="space-y-1 leading-relaxed [overflow-wrap:anywhere]">
          {mine ? <p className="whitespace-pre-wrap">{message.content}</p> : <FormattedText text={message.content} />}
        </div>
        <p className="mt-1 flex items-center justify-end gap-1 text-xs text-muted">
          {time}
          {mine && <Ticks answered={answered} />}
        </p>
      </div>

      {message.jobs?.length > 0 && (
        <ul aria-label="Matching jobs" className="mt-2 w-full max-w-[88%] space-y-2 sm:max-w-[75%]">
          {message.jobs.map((job) => <JobCard key={job.link} job={job} />)}
        </ul>
      )}

      {!mine && (
        <div className="mt-1 max-w-[88%] text-sm text-muted sm:max-w-[75%]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div role="group" aria-label="Rate this reply" className="flex">
              {RATINGS.map(([value, face, label]) => (
                <button key={value} type="button" title={label} aria-label={label}
                  aria-pressed={message.feedback === value}
                  onClick={() => onRate(message.id, value)}
                  className="rounded-full px-1.5 py-1 text-base opacity-60 hover:opacity-100 aria-pressed:bg-white aria-pressed:opacity-100 aria-pressed:ring-1 aria-pressed:ring-brand">
                  {face}
                </button>
              ))}
            </div>
            <button type="button" aria-expanded={showDetails}
              onClick={() => setShowDetails(!showDetails)} className="underline underline-offset-2">
              {total(usage, "input_tokens") + total(usage, "output_tokens")} tokens,{" "}
              {money(total(usage, "cost_usd"))}
            </button>
          </div>
          {showDetails && (
            <div className="mt-1 rounded-lg bg-white p-3">
              <table className="w-full text-left tabular-nums">
                <thead>
                  <tr>
                    <th className="pr-4 font-medium">Stage</th>
                    <th className="pr-4 text-right font-medium">In</th>
                    <th className="pr-4 text-right font-medium">Out</th>
                    <th className="text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((row, i) => (
                    <tr key={i}>
                      <td className="pr-4">{STAGES[row.stage] ?? row.stage}</td>
                      <td className="pr-4 text-right">{row.is_estimate && "~"}{row.input_tokens}</td>
                      <td className="pr-4 text-right">{row.output_tokens}</td>
                      <td className="text-right">{money(row.cost_usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {message.sources?.length > 0 && (
                <>
                  <p className="mt-3 font-medium">Knowledge Base sections read</p>
                  <ul className="list-disc pl-5">
                    {message.sources.map((name) => <li key={name}>{name.split(" > ").slice(-2).join(" > ")}</li>)}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
