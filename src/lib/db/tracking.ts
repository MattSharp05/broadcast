import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import type { TokenTotals } from "@/lib/domain/factory/usage";
import type { VideoCost } from "@/lib/domain/costs";
import {
  parseConfig,
  routineAbout,
  genreMixLabel,
  slotCounts,
  type RoutineStatus,
  type SlotStatus,
} from "@/lib/domain/routines";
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

/** One account's gains on one day, from one routine's videos (null: videos outside a routine). */
export interface AccountDay extends DayTotal {
  accountId: string;
  routineId: string | null;
}

/** A routine to filter on, and what it's about (ADR 0010 → Routines). */
export interface TrackedRoutine {
  id: string;
  name: string;
  status: RoutineStatus;
  startsAt: string;
  endsAt: string;
  postsPerDay: number;
  approval: "auto" | "review";
  accountIds: string[];
  /** The template's description, else the start of the planner rules; may be empty. */
  about: string;
  /** "Explainer 60%, brainteaser 40%"; empty without a mix. */
  genres: string;
  tags: string[];
  /** How many of its slots are in each status (what happened: posted, skipped, missed…). */
  counts: Record<SlotStatus, number>;
  total: number;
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
  /** Paid generation, render attempts and step time of the Factory video that made it (Ch 12). */
  cost: VideoCost | null;
  /** The Content Factory video that made it, if any. */
  productionId: string | null;
  /** The routine that made it, if any. */
  routineId: string | null;
}

export interface TrackingData {
  accounts: TrackedAccount[];
  /** Per account per day, from the start of the previous period to today. */
  days: AccountDay[];
  videos: TrackedVideo[];
  /** Routines with tracked videos, or running now; newest first. */
  routines: TrackedRoutine[];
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
  const [
    accounts,
    daily,
    videos,
    gains,
    posts,
    tokens,
    videoRoutines,
    routines,
    routineAccounts,
    costs,
    slotCountRows,
  ] = await Promise.all([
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
    db.rpc("tracking_video_routines", { p_workspace_id: workspaceId }),
    db
      .from("routines")
      .select(
        "id, name, status, starts_at, ends_at, posts_per_day, approval, config, tags, routine_templates(description)",
      )
      .eq("workspace_id", workspaceId)
      .order("starts_at", { ascending: false }),
    db.from("routine_accounts").select("routine_id, account_id").eq("workspace_id", workspaceId),
    db.rpc("tracking_video_costs", { p_workspace_id: workspaceId }),
    db.rpc("routine_slot_counts", { p_workspace_id: workspaceId }),
  ]);
  for (const r of [
    accounts,
    daily,
    videos,
    gains,
    posts,
    tokens,
    videoRoutines,
    routines,
    routineAccounts,
    costs,
    slotCountRows,
  ]) {
    if (r.error) throw new Error(`Loading Tracking failed: ${r.error.message}`);
  }
  const gainBy = new Map((gains.data ?? []).map((g) => [g.video_id, g]));
  const tokensBy = new Map((tokens.data ?? []).map((t) => [t.post_id, t]));
  const costBy = new Map((costs.data ?? []).map((c) => [c.post_id, c]));
  const routineBy = new Map((videoRoutines.data ?? []).map((r) => [r.video_id, r.routine_id]));
  const withVideos = new Set(routineBy.values());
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
        routineId: d.routine_id,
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
      const c = v.post_id ? costBy.get(v.post_id) : undefined;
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
        cost: c
          ? {
              spendUsd: c.spend_usd,
              renderAttempts: c.render_attempts,
              fixSeconds: c.fix_seconds,
              totalSeconds: c.total_seconds,
            }
          : null,
        productionId: t?.production_id ?? c?.production_id ?? null,
        routineId: routineBy.get(v.id) ?? null,
      };
    }),
    routines: (routines.data ?? [])
      .filter((r) => withVideos.has(r.id) || r.status === "running" || r.status === "paused")
      .map((r) => {
        const config = parseConfig(r.config);
        const template = r.routine_templates;
        const counts = slotCounts([]);
        for (const c of slotCountRows.data ?? [])
          if (c.routine_id === r.id && c.status in counts) counts[c.status as SlotStatus] += c.n;
        return {
          id: r.id,
          name: r.name,
          status: r.status as RoutineStatus,
          startsAt: r.starts_at,
          endsAt: r.ends_at,
          postsPerDay: r.posts_per_day,
          approval: r.approval as "auto" | "review",
          accountIds: (routineAccounts.data ?? [])
            .filter((l) => l.routine_id === r.id)
            .map((l) => l.account_id),
          about: routineAbout({
            templateDescription: template?.description ?? null,
            rules: config.rules,
          }),
          genres: genreMixLabel(config.genreMix),
          tags: r.tags,
          counts,
          total: Object.values(counts).reduce((a, b) => a + b, 0),
        };
      }),
  };
}

/** Adds each account's (and routine's) posts per day to its day rows (a day with posts but no gains gets a row). */
function withPosts(
  days: AccountDay[],
  posts: readonly { account_id: string; routine_id: string | null; day: string; posts: number }[],
): AccountDay[] {
  const key = (accountId: string, routineId: string | null, day: string) =>
    `${accountId}|${routineId ?? ""}|${day}`;
  const byKey = new Map(days.map((d) => [key(d.accountId, d.routineId, d.day), d]));
  for (const p of posts) {
    const row = byKey.get(key(p.account_id, p.routine_id, p.day));
    if (row) row.posts = p.posts;
    else {
      const added = {
        accountId: p.account_id,
        routineId: p.routine_id,
        day: p.day,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        posts: p.posts,
      };
      byKey.set(key(p.account_id, p.routine_id, p.day), added);
      days.push(added);
    }
  }
  return days;
}
