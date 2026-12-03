import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import type { TokenTotals } from "@/lib/domain/factory/usage";
import type { DayTotal } from "@/lib/domain/tracking";

type Db = SupabaseClient<Database>;

export interface TrackedAccount {
  id: string;
  handle: string;
  platform: string;
  brand: string;
  tags: string[];
  followers: number | null;
  syncedAt: string | null;
}

/** One account's gains on one day. */
export interface AccountDay extends DayTotal {
  accountId: string;
}

export interface TrackedVideo {
  id: string;
  accountId: string;
  platform: string;
  caption: string;
  permalink: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  postId: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  /** Views gained in the range. */
  rangeViews: number;
  bestDay: string | null;
  bestDayViews: number | null;
  statsAt: string | null;
  /** Claude tokens the Content Factory used to make it; null when no session reported any. */
  tokens: TokenTotals | null;
  /** The Content Factory video that made it, if any. */
  productionId: string | null;
}

export interface TrackingData {
  accounts: TrackedAccount[];
  /** Per account per day, from the start of the previous period to today. */
  days: AccountDay[];
  videos: TrackedVideo[];
}

const VIDEO_ROWS = 1000;

/**
 * Everything the Tracking page shows for the days `prevFrom`…`to`, as the signed-in user. Days are
 * local to `timezone` (the workspace's), which also buckets the posts per day.
 */
export async function loadTracking(
  db: Db,
  workspaceId: string,
  range: { prevFrom: string; from: string; to: string },
  timezone: string,
): Promise<TrackingData> {
  const [accounts, daily, videos, gains, posts, tokens] = await Promise.all([
    db
      .from("social_accounts")
      .select("id, handle, platform, tags, followers, videos_synced_at, brands(name)")
      .eq("workspace_id", workspaceId)
      .order("created_at"),
    db.rpc("tracking_daily", {
      p_workspace_id: workspaceId,
      p_from: range.prevFrom,
      p_to: range.to,
    }),
    db
      .from("platform_videos")
      .select(
        "id, account_id, platform, caption, permalink, thumbnail_url, published_at, post_id, views, likes, comments, shares, saves, stats_at",
      )
      .eq("workspace_id", workspaceId)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(VIDEO_ROWS),
    db.rpc("tracking_video_gains", {
      p_workspace_id: workspaceId,
      p_from: range.from,
      p_to: range.to,
    }),
    db.rpc("tracking_posts", {
      p_workspace_id: workspaceId,
      p_from: range.prevFrom,
      p_to: range.to,
      p_tz: timezone,
    }),
    db.rpc("tracking_video_tokens", { p_workspace_id: workspaceId }),
  ]);
  for (const r of [accounts, daily, videos, gains, posts, tokens]) {
    if (r.error) throw new Error(`Loading Tracking failed: ${r.error.message}`);
  }
  const gainBy = new Map((gains.data ?? []).map((g) => [g.video_id, g]));
  const tokensBy = new Map((tokens.data ?? []).map((t) => [t.post_id, t]));
  return {
    accounts: (accounts.data ?? []).map((a) => ({
      id: a.id,
      handle: a.handle,
      platform: a.platform,
      brand: (a.brands as { name: string } | null)?.name ?? "",
      tags: a.tags,
      followers: a.followers,
      syncedAt: a.videos_synced_at,
    })),
    days: withPosts(
      (daily.data ?? []).map((d) => ({
        accountId: d.account_id,
        day: d.day,
        views: d.views,
        likes: d.likes,
        comments: d.comments,
        shares: d.shares,
        saves: d.saves,
        posts: 0,
      })),
      posts.data ?? [],
    ),
    videos: (videos.data ?? []).map((v) => {
      const g = gainBy.get(v.id);
      const t = v.post_id ? tokensBy.get(v.post_id) : undefined;
      return {
        id: v.id,
        accountId: v.account_id,
        platform: v.platform,
        caption: v.caption,
        permalink: v.permalink,
        thumbnailUrl: v.thumbnail_url,
        publishedAt: v.published_at,
        postId: v.post_id,
        views: v.views,
        likes: v.likes,
        comments: v.comments,
        shares: v.shares,
        saves: v.saves,
        rangeViews: g?.views ?? 0,
        bestDay: g?.best_day ?? null,
        bestDayViews: g?.best_views ?? null,
        statsAt: v.stats_at,
        tokens: t
          ? {
              input: t.input_tokens,
              output: t.output_tokens,
              cacheRead: t.cache_read_tokens,
              cacheWrite: t.cache_write_tokens,
            }
          : null,
        productionId: t?.production_id ?? null,
      };
    }),
  };
}

/** Adds each account's posts per day to its day rows (a day with posts but no gains gets a row). */
function withPosts(
  days: AccountDay[],
  posts: readonly { account_id: string; day: string; posts: number }[],
): AccountDay[] {
  const byKey = new Map(days.map((d) => [`${d.accountId}|${d.day}`, d]));
  for (const p of posts) {
    const row = byKey.get(`${p.account_id}|${p.day}`);
    if (row) row.posts = p.posts;
    else {
      const added = {
        accountId: p.account_id,
        day: p.day,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        posts: p.posts,
      };
      byKey.set(`${p.account_id}|${p.day}`, added);
      days.push(added);
    }
  }
  return days;
}
