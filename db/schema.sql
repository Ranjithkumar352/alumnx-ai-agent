-- Alumnx AI Assistant: database tables.
-- Run once in Supabase: SQL Editor > New query > paste > Run.

create extension if not exists vector;

create table public.kb_chunks (
  id bigint generated always as identity primary key,
  position int not null unique,
  parent text not null,
  section text not null,
  content text not null,
  embedding vector(768) not null,
  search tsvector generated always as (
    setweight(to_tsvector('english', section), 'A') || to_tsvector('english', content)
  ) stored
);
-- About 50 rows, so an exact scan is fast and no vector index is needed.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on public.conversations (user_id, updated_at desc);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  question_type text,
  sources jsonb not null default '[]',
  jobs jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, id);

-- One row per AI call, so cost can be added up by stage, query or conversation.
create table public.usage_events (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  stage text not null,
  model text not null,
  input_tokens int not null,
  output_tokens int not null,
  cost_usd numeric(14, 9) not null,
  is_estimate boolean not null default false,
  created_at timestamptz not null default now()
);
create index usage_events_conversation_idx on public.usage_events (conversation_id);
create index usage_events_message_idx on public.usage_events (message_id);

-- Human feedback is per reply. AI sentiment is per conversation (message_id is null).
create table public.feedback (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id bigint references public.messages (id) on delete cascade,
  source text not null check (source in ('human', 'ai')),
  rating text not null check (rating in ('happy', 'neutral', 'not_happy')),
  created_at timestamptz not null default now(),
  check ((source = 'human') = (message_id is not null))
);
create unique index feedback_human_idx on public.feedback (message_id) where source = 'human';
create unique index feedback_ai_idx on public.feedback (conversation_id) where source = 'ai';
create index feedback_conversation_idx on public.feedback (conversation_id);

-- Key details only. The resume file itself is never stored.
create table public.resume_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  profile jsonb not null,
  updated_at timestamptz not null default now()
);

-- Only our backend may read these tables. RLS is on with no policies, and the
-- browser roles have no grants, so the public key cannot reach any data.
alter table public.kb_chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.usage_events enable row level security;
alter table public.feedback enable row level security;
alter table public.resume_profiles enable row level security;
revoke all on public.kb_chunks, public.conversations, public.messages,
  public.usage_events, public.feedback, public.resume_profiles from anon, authenticated;
