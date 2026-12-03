-- Tracking (ADR 0010): how many videos each account published per local day, for "Posts a day".
-- Counts every video on the account (platform_videos), not only Broadcast's posts, so it matches
-- what the views cover. Days are in the workspace timezone, like platform_video_days.
create or replace function public.tracking_posts(
  p_workspace_id uuid,
  p_from date,
  p_to date,
  p_tz text
)
returns table (day date, account_id uuid, posts bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select (v.published_at at time zone p_tz)::date as day, v.account_id, count(*)::bigint
  from public.platform_videos v
  where v.workspace_id = p_workspace_id
    -- A day either side of the range in UTC, then the exact local days.
    and v.published_at >= (p_from - 1)::timestamptz
    and v.published_at < (p_to + 2)::timestamptz
    and (v.published_at at time zone p_tz)::date between p_from and p_to
  group by 1, 2
$$;

grant execute on function public.tracking_posts(uuid, date, date, text) to authenticated, service_role;
