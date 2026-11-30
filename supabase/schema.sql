-- ─────────────────────────────────────────────────────────────────────────────
-- VOXLUME database schema (Supabase / PostgreSQL)
-- Run once in Supabase → SQL Editor (safe to re-run).
--
-- Security model: Row Level Security is ENABLED on every table and NO policies
-- are created, so the public `anon` and `authenticated` roles can read or write
-- nothing. Only the server, using SUPABASE_SERVICE_ROLE_KEY (which bypasses
-- RLS), can access data. Never expose the service-role key to the browser.
-- ─────────────────────────────────────────────────────────────────────────────

create extension if not exists pgcrypto;

-- Long-term memories about the owner
create table if not exists public.memories (
  id          uuid primary key default gen_random_uuid(),
  key         text not null check (char_length(key) between 1 and 60),
  value       text not null check (char_length(value) between 1 and 600),
  created_at  timestamptz not null default now()
);

-- Tasks (from meetings, conversations or manual entry)
create table if not exists public.tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 200),
  due_at      timestamptz,
  done        boolean not null default false,
  source      text not null default 'manual' check (source in ('meeting', 'conversation', 'manual')),
  created_at  timestamptz not null default now()
);
create index if not exists tasks_open_due_idx on public.tasks (done, due_at);

-- Sensitive actions waiting for / decided by the owner
create table if not exists public.approvals (
  id          text primary key default gen_random_uuid()::text,
  tool        text not null,
  title       text,
  summary     text,
  payload     jsonb not null default '{}'::jsonb,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index if not exists approvals_status_idx on public.approvals (status, created_at desc);

-- Every tool execution (secrets are redacted before insert)
create table if not exists public.action_log (
  id          uuid primary key default gen_random_uuid(),
  tool        text not null,
  input       jsonb,
  result      jsonb,
  ok          boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists action_log_created_idx on public.action_log (created_at desc);

-- Phone calls handled by the AI receptionist (Phase 6)
create table if not exists public.calls (
  id          uuid primary key default gen_random_uuid(),
  caller      text,
  started_at  timestamptz not null default now(),
  duration_s  integer not null default 0 check (duration_s >= 0),
  summary     text,
  intent      text check (intent in ('Brand Deal', 'Personal', 'Spam')),
  raw         jsonb
);
create index if not exists calls_started_idx on public.calls (started_at desc);

-- AI note-taker sessions (Phase 6)
create table if not exists public.meetings (
  id            uuid primary key default gen_random_uuid(),
  event_id      text,
  bot_id        text unique,
  status        text not null default 'joining' check (status in ('joining', 'in_call', 'done', 'failed')),
  transcript    text,
  summary       text,
  action_items  jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists meetings_event_idx on public.meetings (event_id);

-- Phase 6 additions (safe on existing installs)
alter table public.calls    add column if not exists external_id text;
alter table public.calls    add column if not exists number text;
alter table public.calls    add column if not exists missed boolean not null default false;
create unique index if not exists calls_external_id_key on public.calls (external_id);
alter table public.meetings add column if not exists decisions jsonb not null default '[]'::jsonb;
alter table public.meetings add column if not exists meet_url text;
alter table public.meetings add column if not exists updated_at timestamptz not null default now();

-- Stock research watchlist (Phase 7)
create table if not exists public.watchlist (
  id        uuid primary key default gen_random_uuid(),
  ticker    text not null check (ticker ~ '^[A-Z0-9.&-]{1,20}$'),
  exchange  text not null check (exchange in ('NSE', 'BSE', 'US')),
  unique (ticker, exchange)
);

-- Phase 7 addition: optional display name for watchlist rows
alter table public.watchlist add column if not exists name text;

-- Small key/value store for app state (e.g. the "Pause VOXLUME" switch)
create table if not exists public.app_state (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ── Row Level Security: on everywhere, no policies → server-only access ──────
alter table public.memories   enable row level security;
alter table public.tasks      enable row level security;
alter table public.approvals  enable row level security;
alter table public.action_log enable row level security;
alter table public.calls      enable row level security;
alter table public.meetings   enable row level security;
alter table public.watchlist  enable row level security;
alter table public.app_state  enable row level security;

-- Belt and braces: the public API roles get no table privileges at all.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
  end if;
end $$;
