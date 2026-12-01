import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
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
}

export interface TrackingData {
  accounts: TrackedAccount[];
  /** Per account per day, from the start of the previous period to today. */
  days: AccountDay[];
  videos: TrackedVideo[];
}

const VIDEO_ROWS = 1000;

/** Everything the Tracking page shows for the days `prevFrom`…`to`, as the signed-in user. */
export async function loadTracking(
  db: Db,
  workspaceId: string,
  range: { prevFrom: string; from: string; to: string },
): Promise<TrackingData> {
  const [accounts, daily, videos, gains] = await Promise.all([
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
  ]);
  for (const r of [accounts, daily, videos, gains]) {
    if (r.error) throw new Error(`Loading Tracking failed: ${r.error.message}`);
  }
  const gainBy = new Map((gains.data ?? []).map((g) => [g.video_id, g]));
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
    days: (daily.data ?? []).map((d) => ({
      accountId: d.account_id,
      day: d.day,
      views: d.views,
      likes: d.likes,
      comments: d.comments,
      shares: d.shares,
      saves: d.saves,
    })),
    videos: (videos.data ?? []).map((v) => {
      const g = gainBy.get(v.id);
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
      };
    }),
  };
}
