-- Insights (ADR 0012, The Explainer Playbook ch 10): each post's numbers frozen at fixed ages, the
-- readings a Claude session writes about them, and the insights-scoped factory token that session
-- uses.
--
-- post_snapshots: a Broadcast post's lifetime numbers as the hourly video sync (sync-videos.ts) saw
-- them when the post first passed each age (24 h, 72 h, 7 d, 28 d). Raw counts only; every rate is
-- computed in src/lib/domain/insights.ts, never stored. avg_watch_s, skip_rate and follows stay
-- null until the provider reports them (Instagram's sync doesn't fetch them yet).
-- post_readings: one reading per snapshot (Observed / Hypotheses, no causal claims), posted by the
-- daily readings session (docs/factory-api.md → Insights readings).
-- insights_runs: each daily readings fire (or the Sandbox's fake runner), so it runs once a day.

create table public.post_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  post_id uuid not null,
  -- The tracked video the numbers came from (null once it's gone from the account's list).
  video_id uuid,
  age text not null check (age in ('24h', '72h', '7d', '28d')),
  published_at timestamptz not null,
  captured_at timestamptz not null,
  views bigint check (views >= 0),
  reach bigint check (reach >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  saves bigint check (saves >= 0),
  -- Average watch time in seconds, the platform's skip rate (0–1), follows from the video.
  avg_watch_s numeric(8, 3) check (avg_watch_s >= 0),
  skip_rate numeric(6, 5) check (skip_rate between 0 and 1),
  follows bigint check (follows >= 0),
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (post_id, age),
  unique (post_id, age, workspace_id),
  foreign key (post_id, workspace_id)
    references public.posts (id, workspace_id) on delete cascade,
  foreign key (video_id, workspace_id)
    references public.platform_videos (id, workspace_id) on delete set null (video_id)
);

create index post_snapshots_workspace_age_idx on public.post_snapshots (workspace_id, age, captured_at desc);

create table public.post_readings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  post_id uuid not null,
  age text not null check (age in ('24h', '72h', '7d', '28d')),
  observed text[] not null default '{}' check (cardinality(observed) <= 6),
  hypotheses text[] not null default '{}' check (cardinality(hypotheses) <= 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (post_id, age),
  foreign key (post_id, age, workspace_id)
    references public.post_snapshots (post_id, age, workspace_id) on delete cascade
);

create index post_readings_workspace_created_idx on public.post_readings (workspace_id, created_at desc);

create table public.insights_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- session: fired through the routines API; manual: no routine set up (the prompt is in message);
  -- fake: the Sandbox's runner wrote canned readings; error: the fire failed.
  kind text not null check (kind in ('session', 'manual', 'fake', 'error')),
  -- Snapshots without a reading when it ran.
  due integer not null default 0 check (due >= 0),
  session_url text,
  message text,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create index insights_runs_workspace_created_idx on public.insights_runs (workspace_id, created_at desc);

create trigger post_readings_updated_at before update on public.post_readings
  for each row execute function public.set_updated_at();

-- ───────────────────────────── insights tokens ─────────────────────────────

-- A factory token is for one video, one routine (the planner), or (the readings session) the
-- workspace's insights.
alter table public.factory_tokens add column insights boolean not null default false;
alter table public.factory_tokens drop constraint factory_tokens_one_scope;
alter table public.factory_tokens
  add constraint factory_tokens_one_scope
  check (num_nonnulls(production_id, routine_id) + insights::int = 1);

-- ───────────────────────────── grants + RLS ─────────────────────────────

grant select, insert, update, delete on
  public.post_snapshots,
  public.post_readings,
  public.insights_runs
to authenticated;

alter table public.post_snapshots enable row level security;
alter table public.post_readings enable row level security;
alter table public.insights_runs enable row level security;

create policy allowed_user_all on public.post_snapshots for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));
create policy allowed_user_all on public.post_readings for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));
create policy allowed_user_all on public.insights_runs for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));
