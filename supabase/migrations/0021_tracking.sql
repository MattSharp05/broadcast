-- Tracking (views and metrics for every video on every connected account, ADR 0010).
--
-- platform_videos: one row per video on an account, whether Broadcast posted it or not, with its
-- lifetime numbers as last fetched. post_id links the ones Broadcast posted.
-- platform_video_days: one row per video per day (the workspace's local day) with the lifetime
-- numbers at the end of that day (the latest fetch that day) and what the video gained since the
-- day before. views_gain is null on a video's first day when it was already older than two days
-- (its earlier views came before tracking began, so they aren't counted as that day's views).
-- Days the scheduler missed are filled in evenly between two fetches
-- (src/lib/domain/tracking.ts → dayRows).

create table public.platform_videos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  account_id uuid not null,
  platform public.platform not null,
  external_id text not null check (length(external_id) > 0),
  post_id uuid,
  caption text not null default '',
  permalink text,
  thumbnail_url text,
  published_at timestamptz,
  views bigint check (views >= 0),
  reach bigint check (reach >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  saves bigint check (saves >= 0),
  -- When these numbers were fetched.
  stats_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  unique (account_id, external_id),
  foreign key (account_id, workspace_id)
    references public.social_accounts (id, workspace_id) on delete cascade,
  foreign key (post_id, workspace_id)
    references public.posts (id, workspace_id) on delete set null (post_id)
);

create index platform_videos_workspace_idx on public.platform_videos (workspace_id, published_at desc);
create index platform_videos_post_idx on public.platform_videos (post_id) where post_id is not null;

create table public.platform_video_days (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  video_id uuid not null,
  day date not null,
  views bigint check (views >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  saves bigint check (saves >= 0),
  views_gain bigint,
  likes_gain bigint,
  comments_gain bigint,
  shares_gain bigint,
  saves_gain bigint,
  -- false: filled in between two fetches (the scheduler missed this day).
  measured boolean not null default true,
  taken_at timestamptz not null default now(),
  primary key (video_id, day),
  foreign key (video_id, workspace_id)
    references public.platform_videos (id, workspace_id) on delete cascade
);

create index platform_video_days_workspace_day_idx on public.platform_video_days (workspace_id, day);

-- When each account's videos were last synced, and when to try again after a failure.
alter table public.social_accounts
  add column videos_synced_at timestamptz,
  add column videos_retry_at timestamptz;

create trigger platform_videos_updated_at before update on public.platform_videos
  for each row execute function public.set_updated_at();

-- ───────────────────────────── grants + RLS ─────────────────────────────

grant select, insert, update, delete on public.platform_videos, public.platform_video_days
to authenticated;

alter table public.platform_videos enable row level security;
alter table public.platform_video_days enable row level security;

create policy allowed_user_all on public.platform_videos for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));
create policy allowed_user_all on public.platform_video_days for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));

-- ───────────────────────────── reads ─────────────────────────────

-- What every account gained per day between p_from and p_to (inclusive), and how many of its
-- videos were published that day. Runs as the caller (RLS applies).
create or replace function public.tracking_daily(p_workspace_id uuid, p_from date, p_to date)
returns table (
  day date,
  account_id uuid,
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
  select d.day, v.account_id,
    coalesce(sum(d.views_gain), 0)::bigint,
    coalesce(sum(d.likes_gain), 0)::bigint,
    coalesce(sum(d.comments_gain), 0)::bigint,
    coalesce(sum(d.shares_gain), 0)::bigint,
    coalesce(sum(d.saves_gain), 0)::bigint
  from public.platform_video_days d
  join public.platform_videos v on v.id = d.video_id and v.workspace_id = d.workspace_id
  where d.workspace_id = p_workspace_id and d.day between p_from and p_to
  group by d.day, v.account_id
$$;

-- What each video gained between p_from and p_to (inclusive).
create or replace function public.tracking_video_gains(p_workspace_id uuid, p_from date, p_to date)
returns table (video_id uuid, views bigint, likes bigint, best_day date, best_views bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.video_id,
    coalesce(sum(d.views_gain), 0)::bigint,
    coalesce(sum(d.likes_gain), 0)::bigint,
    (array_agg(d.day order by d.views_gain desc nulls last))[1],
    max(d.views_gain)::bigint
  from public.platform_video_days d
  where d.workspace_id = p_workspace_id and d.day between p_from and p_to
  group by d.video_id
$$;

grant execute on function public.tracking_daily(uuid, date, date) to authenticated, service_role;
grant execute on function public.tracking_video_gains(uuid, date, date) to authenticated, service_role;

-- ───────────────────────────── backfill ─────────────────────────────

-- Every published post with a platform id becomes a tracked video, and its stats snapshots
-- (1 h … 7 d) become day rows, so Tracking has history from the first day.
insert into public.platform_videos (
  workspace_id, account_id, platform, external_id, post_id, caption, permalink, published_at
)
select p.workspace_id, p.account_id, a.platform, p.media_ig_id, p.id, p.caption, p.permalink,
  p.published_at
from public.posts p
join public.social_accounts a on a.id = p.account_id and a.workspace_id = p.workspace_id
where p.status = 'published' and p.media_ig_id is not null
on conflict (account_id, external_id) do nothing;

with snaps as (
  select v.workspace_id, v.id as video_id, v.published_at,
    (m.taken_at at time zone coalesce(s.timezone, 'UTC'))::date as day,
    m.taken_at, m.views, m.likes, m.comments, m.shares, m.saves,
    row_number() over (
      partition by v.id, (m.taken_at at time zone coalesce(s.timezone, 'UTC'))::date
      order by m.taken_at desc
    ) as rn
  from public.platform_videos v
  join public.post_metrics m on m.post_id = v.post_id and m.workspace_id = v.workspace_id
  join public.settings s on s.workspace_id = v.workspace_id
  where m.taken_at is not null and not m.missed and m.views is not null
),
days as (
  select *,
    lag(views) over w as p_views, lag(likes) over w as p_likes,
    lag(comments) over w as p_comments, lag(shares) over w as p_shares,
    lag(saves) over w as p_saves, row_number() over w as nth
  from snaps
  where rn = 1
  window w as (partition by video_id order by day)
)
insert into public.platform_video_days (
  workspace_id, video_id, day, views, likes, comments, shares, saves,
  views_gain, likes_gain, comments_gain, shares_gain, saves_gain, taken_at
)
select workspace_id, video_id, day, views, likes, comments, shares, saves,
  -- The first snapshot of a post is counted in full: Broadcast saw it from the start.
  case when nth = 1 then views else greatest(views - p_views, 0) end,
  case when nth = 1 then likes else greatest(likes - p_likes, 0) end,
  case when nth = 1 then comments else greatest(comments - p_comments, 0) end,
  case when nth = 1 then shares else greatest(shares - p_shares, 0) end,
  case when nth = 1 then saves else greatest(saves - p_saves, 0) end,
  taken_at
from days
on conflict (video_id, day) do nothing;

-- The latest numbers on each backfilled video.
update public.platform_videos v
set views = d.views, likes = d.likes, comments = d.comments, shares = d.shares,
  saves = d.saves, stats_at = d.taken_at
from (
  select distinct on (video_id) video_id, views, likes, comments, shares, saves, taken_at
  from public.platform_video_days
  order by video_id, day desc
) d
where d.video_id = v.id;
