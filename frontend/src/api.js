import { createClient } from "@supabase/supabase-js";

let supabase;

export async function getSupabase() {
  if (!supabase) {
    const reply = await fetch("/api/config");
    if (!reply.ok) throw new Error("The server is not responding. Please try again.");
    const { supabaseUrl, supabaseKey } = await reply.json();
    supabase = createClient(supabaseUrl, supabaseKey);
  }
  return supabase;
}

export async function api(path, { method = "GET", body } = {}) {
  const { data } = await (await getSupabase()).auth.getSession();
  const isFile = body instanceof FormData;
  let reply;
  try {
    reply = await fetch(`/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        ...(body && !isFile && { "Content-Type": "application/json" }),
      },
      body: isFile ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error("You seem to be offline. Check your connection and try again.");
  }
  const result = await reply.json().catch(() => null);
  if (!reply.ok) {
    const detail = result?.detail;
    throw new Error(typeof detail === "string" ? detail : "Something went wrong. Please try again.");
  }
  return result;
}
