import { lazy, Suspense, useEffect, useState } from "react";
import { api, getSupabase } from "./api.js";
import Chat from "./Chat.jsx";
import Login from "./Login.jsx";

const Dashboard = lazy(() => import("./Dashboard.jsx"));

function Home({ user }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [page, setPage] = useState("chat");

  useEffect(() => { api("/me").then((me) => setIsAdmin(me.isAdmin)).catch(() => {}); }, []);

  if (page === "dashboard") {
    return (
      <Suspense fallback={<p className="p-8 text-center text-muted">Loading...</p>}>
        <Dashboard onClose={() => setPage("chat")} />
      </Suspense>
    );
  }
  return <Chat user={user} isAdmin={isAdmin} onOpenDashboard={() => setPage("dashboard")} />;
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [error, setError] = useState("");

  useEffect(() => {
    let subscription;
    getSupabase()
      .then((supabase) => {
        const listener = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
        subscription = listener.data.subscription;
      })
      .catch((err) => setError(err.message));
    return () => subscription?.unsubscribe();
  }, []);

  if (error) return <p className="p-8 text-center">{error}</p>;
  if (session === undefined) return <p className="p-8 text-center text-muted">Loading...</p>;
  // The key gives each person a fresh screen when accounts change.
  return session ? <Home key={session.user.id} user={session.user} /> : <Login />;
}
