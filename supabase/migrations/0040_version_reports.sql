-- Version reports (BC-60…63, playbook Ch 2, 6, 9, 12): what each render's checks found, its
-- review stills and revision log, kept per version; every step run timed, so Tracking can show
-- how much of a video's making went on fixes; and the costs per posted video.
--
-- * The new version columns are set at insert like the rest of a version (the immutability
--   trigger of 0015 already refuses any later change to them).
-- * production_step_runs: one row per run of a step (a first run, a redo or a routine retry, or a
--   revise session answering notes), with when it started and finished. Cascades from
--   productions, so reset_sandbox() clears it with the Sandbox's videos.

-- ───────────────────────────── version reports ─────────────────────────────

alter table public.production_versions
  -- The measured checks of qa-render.json: [{id, category, status, measured, threshold, note?}].
  add column qa jsonb check (qa is null or jsonb_typeof(qa) = 'array'),
  -- The fresh visual reviewer's rubric: {scores: {frame0, …}, total, passed, notes}.
  add column visual_score jsonb check (visual_score is null or jsonb_typeof(visual_score) = 'object'),
  -- Review stills: [{url, t_s, caption}] (storage refs in the factory bucket).
  add column stills jsonb not null default '[]' check (jsonb_typeof(stills) = 'array'),
  -- The session's revision log for this version: {voice_takes, renders, sessions, fix_passes,
  -- minutes, notes: [{stage, reason}]}.
  add column revisions jsonb check (revisions is null or jsonb_typeof(revisions) = 'object'),
  -- A routine render's own check: {passed, notes}.
  add column self_review jsonb check (self_review is null or jsonb_typeof(self_review) = 'object');

-- ───────────────────────────── step runs ─────────────────────────────

create table public.production_step_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  production_id uuid not null,
  -- A pipeline step, or 'revise' (a session answering a batch of notes).
  step text not null
    check (step in ('idea', 'script', 'style', 'visuals', 'face_quote', 'render', 'revise')),
  -- first: the step's first run; redo: a rerun (Matthew's redo or rework, or a routine's retry);
  -- revise: answering notes. Redo and revise time is "time on fixes".
  kind text not null check (kind in ('first', 'redo', 'revise')),
  -- Why it ran again (the redo note, the retry reason, "3 notes on v2").
  reason text check (length(reason) <= 500),
  outcome text not null default 'running' check (outcome in ('running', 'done', 'failed')),
  started_at timestamptz not null,
  finished_at timestamptz check (finished_at >= started_at),
  created_at timestamptz not null default now(),
  foreign key (production_id, workspace_id)
    references public.productions (id, workspace_id) on delete cascade
);

create index production_step_runs_workspace_idx on public.production_step_runs (workspace_id);
create index production_step_runs_production_idx
  on public.production_step_runs (production_id, started_at);

grant select, insert, update, delete on public.production_step_runs to authenticated;
alter table public.production_step_runs enable row level security;
create policy allowed_user_all on public.production_step_runs for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));

-- ───────────────────────────── costs per posted video ─────────────────────────────

-- For every posted Factory video: its paid generation (as the budget counts it), how many times
-- it was rendered (render runs and revise sessions, at least its versions), and the time its
-- step runs took, all of it and the part spent on fixes (redo and revise runs).
create or replace function public.tracking_video_costs(p_workspace_id uuid)
returns table (
  post_id uuid,
  production_id uuid,
  routine_id uuid,
  spend_usd numeric,
  render_attempts bigint,
  fix_seconds numeric,
  total_seconds numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.post_id, p.id, p.routine_id,
    coalesce((
      select sum(case when j.status = 'failed' then coalesce(j.cost_usd, 0)
                      else coalesce(j.cost_usd, j.quote_usd) end)
      from public.gen_jobs j
      where j.workspace_id = p.workspace_id and j.production_id = p.id
    ), 0)::numeric,
    greatest(
      (select count(*) from public.production_versions v
        where v.workspace_id = p.workspace_id and v.production_id = p.id),
      (select count(*) from public.production_step_runs r
        where r.workspace_id = p.workspace_id and r.production_id = p.id
          and r.step in ('render', 'revise'))
    )::bigint,
    coalesce((
      select sum(extract(epoch from (r.finished_at - r.started_at)))
      from public.production_step_runs r
      where r.workspace_id = p.workspace_id and r.production_id = p.id
        and r.finished_at is not null and r.kind in ('redo', 'revise')
    ), 0)::numeric,
    coalesce((
      select sum(extract(epoch from (r.finished_at - r.started_at)))
      from public.production_step_runs r
      where r.workspace_id = p.workspace_id and r.production_id = p.id
        and r.finished_at is not null
    ), 0)::numeric
  from public.productions p
  where p.workspace_id = p_workspace_id and p.post_id is not null
$$;

grant execute on function public.tracking_video_costs(uuid) to authenticated, service_role;
