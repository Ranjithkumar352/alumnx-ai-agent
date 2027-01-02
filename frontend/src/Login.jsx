import { useState } from "react";
import { getSupabase } from "./api.js";

// onGuest returns to a guest chat that is already open.
export default function Login({ onGuest }) {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(action) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { auth } = await getSupabase();
      const { data, error: problem } = await action(auth);
      if (problem) throw problem;
      if (!data.session) setNotice("Check your email to confirm your account, then sign in.");
      return Boolean(data.session);
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    run((auth) =>
      creating ? auth.signUp({ email, password }) : auth.signInWithPassword({ email, password }),
    );
  }

  const input = "mt-1 w-full rounded-lg border border-black/20 bg-white px-3 py-2.5";
  return (
    <main className="chat-paper flex min-h-full items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">Alumnx AI Assistant</h1>
        <p className="mt-1 text-muted">Ask about programs, AI careers and the FDE Talent Hunt.</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => (onGuest ? onGuest() : run((auth) => auth.signInAnonymously()).then((ok) => ok && window.location.reload()))}
          className="mt-6 w-full rounded-lg bg-brand py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Continue as guest
        </button>
        <p className="mt-2 text-sm text-muted">Guest chats stay on this device, and don't move to an account.</p>
        <form onSubmit={submit} className="mt-6 space-y-3 border-t border-black/10 pt-5">
          <label className="block text-sm font-medium">
            Email
            <input className={input} type="email" autoComplete="email" required
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input className={input} type="password" required minLength={creating ? 8 : undefined}
              autoComplete={creating ? "new-password" : "current-password"}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button disabled={busy}
            className="w-full rounded-lg border border-brand py-2.5 font-semibold text-brand hover:bg-brand/5 disabled:opacity-60">
            {creating ? "Create account" : "Sign in"}
          </button>
        </form>
        <button type="button" onClick={() => setCreating(!creating)}
          className="mt-3 text-sm font-medium text-brand underline">
          {creating ? "I already have an account" : "Create an account"}
        </button>
        <p role="alert" className="mt-3 text-sm text-red-700 empty:hidden">{error}</p>
        <p role="status" className="mt-3 text-sm text-brand empty:hidden">{notice}</p>
      </div>
    </main>
  );
}
