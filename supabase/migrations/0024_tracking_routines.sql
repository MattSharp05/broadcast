-- Tracking by routine (ADR 0010 → Routines): the daily numbers and posts a day also split by the
-- routine that made each video, so the page can filter on a routine like it does on an account.
--
-- A video belongs to a routine through Broadcast's post: the routine slot that posted it, else
-- the Content Factory video behind it (productions.routine_id). Videos Broadcast didn't post,
-- and posts from outside a routine, have no routine (null).

create index if not exists routine_slots_post_idx on public.routine_slots (post_id)
  where post_id is not null;
create index if not exists productions_post_idx on public.productions (post_id)
  where post_id is not null;

-- Each tracked video's routine, for the videos that have one.
create or replace function public.tracking_video_routines(p_workspace_id uuid)
returns table (video_id uuid, routine_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.id, coalesce(s.routine_id, p.routine_id)
  from public.platform_videos v
  left join lateral (
    select s.routine_id from public.routine_slots s
    where s.post_id = v.post_id and s.workspace_id = v.workspace_id
    limit 1
  ) s on true
  left join lateral (
    select p.routine_id from public.productions p
    where p.post_id = v.post_id and p.workspace_id = v.workspace_id and p.routine_id is not null
    limit 1
  ) p on true
  where v.workspace_id = p_workspace_id
    and v.post_id is not null
    and coalesce(s.routine_id, p.routine_id) is not null
$$;

grant execute on function public.tracking_video_routines(uuid) to authenticated, service_role;

-- The return types gain routine_id, so the functions are replaced.
drop function if exists public.tracking_daily(uuid, date, date);
drop function if exists public.tracking_posts(uuid, date, date, text);

-- What every account gained per day between p_from and p_to (inclusive), per routine (null for
-- videos outside a routine). Runs as the caller (RLS applies).
create function public.tracking_daily(p_workspace_id uuid, p_from date, p_to date)
returns table (
  day date,
  account_id uuid,
  routine_id uuid,
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with routine_of as (
    select r.video_id, r.routine_id from public.tracking_video_routines(p_workspace_id) r
  )
  select d.day, v.account_id, ro.routine_id,
    coalesce(sum(d.views_gain), 0)::bigint,
    coalesce(sum(d.likes_gain), 0)::bigint,
    coalesce(sum(d.comments_gain), 0)::bigint,
    coalesce(sum(d.shares_gain), 0)::bigint,
    coalesce(sum(d.saves_gain), 0)::bigint
  from public.platform_video_days d
  join public.platform_videos v on v.id = d.video_id and v.workspace_id = d.workspace_id
  left join routine_of ro on ro.video_id = v.id
  where d.workspace_id = p_workspace_id and d.day between p_from and p_to
  group by d.day, v.account_id, ro.routine_id
$$;

-- How many videos each account published per local day, per routine (see 0022).
create function public.tracking_posts(
  p_workspace_id uuid,
  p_from date,
  p_to date,
  p_tz text
)
returns table (day date, account_id uuid, routine_id uuid, posts bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with routine_of as (
    select r.video_id, r.routine_id from public.tracking_video_routines(p_workspace_id) r
  )
  select (v.published_at at time zone p_tz)::date as day, v.account_id, ro.routine_id,
    count(*)::bigint
  from public.platform_videos v
  left join routine_of ro on ro.video_id = v.id
  where v.workspace_id = p_workspace_id
    -- A day either side of the range in UTC, then the exact local days.
    and v.published_at >= (p_from - 1)::timestamptz
    and v.published_at < (p_to + 2)::timestamptz
    and (v.published_at at time zone p_tz)::date between p_from and p_to
  group by 1, 2, 3
$$;

grant execute on function public.tracking_daily(uuid, date, date) to authenticated, service_role;
grant execute on function public.tracking_posts(uuid, date, date, text) to authenticated, service_role;
