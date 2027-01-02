import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { getSupabase } from "./api.js";
import Chat from "./Chat.jsx";
import Login from "./Login.jsx";

const Dashboard = lazy(() => import("./Dashboard.jsx"));
const loading = <p className="p-8 text-center text-muted">Loading...</p>;

function ChatPage() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [showLogin, setShowLogin] = useState(false);
  const [error, setError] = useState("");
  const startingGuest = useRef(false);

  useEffect(() => {
    let subscription;
    getSupabase()
      .then((supabase) => {
        const listener = supabase.auth.onAuthStateChange((event, next) => {
          setSession(next);
          if (event === "SIGNED_IN" && !next.user.is_anonymous) setShowLogin(false);
        });
        subscription = listener.data.subscription;
      })
      .catch((err) => setError(err.message));
    return () => subscription?.unsubscribe();
  }, []);

  // No login is needed: each new visitor gets a private guest account automatically.
  useEffect(() => {
    if (session !== null || startingGuest.current) return;
    startingGuest.current = true;
    getSupabase()
      .then((supabase) => supabase.auth.signInAnonymously())
      .then(({ error: problem }) => { if (problem) throw problem; })
      .catch(() => setShowLogin(true)) // such as too many new guests from one network
      .finally(() => { startingGuest.current = false; });
  }, [session]);

  if (error) return <p className="p-8 text-center">{error}</p>;
  if (showLogin) return <Login onGuest={session ? () => setShowLogin(false) : null} />;
  if (!session) return loading;
  // The key gives each person a fresh screen when accounts change.
  return <Chat key={session.user.id} user={session.user} onSignIn={() => setShowLogin(true)} />;
}

export default function App() {
  const isDashboard = /^\/(admin|dashboard)\/?$/.test(window.location.pathname);
  return isDashboard ? <Suspense fallback={loading}><Dashboard /></Suspense> : <ChatPage />;
}
