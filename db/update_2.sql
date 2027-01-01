-- Only for databases created before job matching was added. Safe to run twice.
alter table public.messages add column if not exists jobs jsonb not null default '[]';
