-- Truetel Agent Portal schema. Run once in the Supabase SQL editor.

create table if not exists public.members (
  email text primary key,
  name text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

create table if not exists public.agent_status (
  slug text primary key,
  status text not null default 'idle' check (status in ('working', 'waiting', 'blocked', 'idle')),
  summary text not null default '',
  client text,
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  agent text not null,
  kind text not null check (kind in ('step', 'waiting', 'done', 'blocked', 'request')),
  summary text not null check (char_length(summary) <= 240),
  client text,
  system text,
  request_id uuid,
  at timestamptz not null default now()
);
create index if not exists events_at_idx on public.events (at desc);

create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  details text check (char_length(details) <= 1000),
  client text check (char_length(client) <= 60),
  urgency text not null default 'this_week' check (urgency in ('today', 'this_week', 'whenever')),
  status text not null default 'new' check (status in ('new', 'approved', 'in_progress', 'done', 'declined')),
  requested_by text not null,
  requested_name text,
  agent text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bridge (
  id int primary key default 1 check (id = 1),
  last_seen timestamptz,
  label text
);
insert into public.bridge (id) values (1) on conflict do nothing;

-- Live counts pulled from Datto RMM and Autotask by the bridge (read-only, counts only).
create table if not exists public.system_status (
  id text primary key,
  connected boolean not null default false,
  metrics jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now()
);

-- Who is signed in, and are they on the team list?
create or replace function public.my_email() returns text
language sql stable as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where lower(m.email) = public.my_email())
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where lower(m.email) = public.my_email() and m.role = 'admin')
$$;

alter table public.members enable row level security;
alter table public.agent_status enable row level security;
alter table public.events enable row level security;
alter table public.requests enable row level security;
alter table public.bridge enable row level security;
alter table public.system_status enable row level security;

-- Team members can read everything. Only the bridge (service role) writes agent status and events.
drop policy if exists "team reads members" on public.members;
create policy "team reads members" on public.members for select to authenticated using (public.is_member());
drop policy if exists "team reads status" on public.agent_status;
create policy "team reads status" on public.agent_status for select to authenticated using (public.is_member());
drop policy if exists "team reads events" on public.events;
create policy "team reads events" on public.events for select to authenticated using (public.is_member());
drop policy if exists "team reads bridge" on public.bridge;
create policy "team reads bridge" on public.bridge for select to authenticated using (public.is_member());
drop policy if exists "team reads systems" on public.system_status;
create policy "team reads systems" on public.system_status for select to authenticated using (public.is_member());
drop policy if exists "team reads requests" on public.requests;
create policy "team reads requests" on public.requests for select to authenticated using (public.is_member());

-- Anyone on the team can ask. A new request always starts as 'new' and in their own name.
drop policy if exists "team submits requests" on public.requests;
create policy "team submits requests" on public.requests for insert to authenticated
  with check (public.is_member() and status = 'new' and lower(requested_by) = public.my_email());

-- Only admins approve, decline or close.
drop policy if exists "admins update requests" on public.requests;
create policy "admins update requests" on public.requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Live updates in the browser.
do $$ begin
  alter publication supabase_realtime add table public.events, public.agent_status, public.requests, public.bridge, public.system_status;
exception when duplicate_object then null; end $$;

-- Open viewing window: anyone with the link can VIEW (not change) until this time.
-- After it, only signed-in team members see anything. Move or remove the date to change it.
create or replace function public.open_view() returns boolean
language sql stable as $$ select now() < timestamptz '2026-12-06 10:00 Asia/Dhaka' $$;

drop policy if exists "open view status" on public.agent_status;
create policy "open view status" on public.agent_status for select to anon using (public.open_view());
drop policy if exists "open view events" on public.events;
create policy "open view events" on public.events for select to anon using (public.open_view());
drop policy if exists "open view bridge" on public.bridge;
create policy "open view bridge" on public.bridge for select to anon using (public.open_view());
drop policy if exists "open view systems" on public.system_status;
create policy "open view systems" on public.system_status for select to anon using (public.open_view());

-- Requests for open viewing, without the requester's email.
create or replace view public.requests_public as
  select id, title, details, client, urgency, status, null::text as requested_by, requested_name, agent, note, created_at, updated_at
  from public.requests where public.open_view();
revoke all on public.requests_public from public, authenticated;
grant select on public.requests_public to anon;

-- Add the team (edit these, then run). The first row should be the engineer who runs the agents.
-- insert into public.members (email, name, role) values
--   ('you@truetel.com.au', 'Your name', 'admin'),
--   ('teammate@truetel.com.au', 'Teammate', 'member');

-- Auto-clean so the free database never fills up. Runs every night at 3am Melbourne (16:00 UTC).
-- Keeps 30 days of activity and 180 days of finished requests. Open requests are never touched.
create extension if not exists pg_cron;
create or replace function public.cleanup_old_data() returns void
language sql security definer set search_path = public as $$
  delete from public.events where at < now() - interval '30 days';
  delete from public.requests where status in ('done', 'declined') and updated_at < now() - interval '180 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$;
select cron.unschedule(jobid) from cron.job where jobname = 'portal-cleanup';
select cron.schedule('portal-cleanup', '0 16 * * *', 'select public.cleanup_old_data()');
