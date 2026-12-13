import { TokenDecryptError } from "@/lib/db/credentials";
import { flagAccount } from "@/lib/db/health";
import {
  COUNT_KEYS,
  MAX_FILL_DAYS,
  SYNC_EVERY_MS,
  addDays,
  dayRows,
  type Counts,
} from "@/lib/domain/tracking";
import { followerDay } from "@/lib/domain/stats-schedule";
import { AGE_MS, dueSnapshotAges } from "@/lib/domain/insights";
import { createDbFakeStore } from "@/lib/providers/fake-store";
import { instagramConfigFromEnv, type InstagramConfig } from "@/lib/providers/instagram";
import {
  ProviderError,
  providerFor,
  type MediaInsights,
  type PlatformVideo,
  type ProviderPlatform,
} from "@/lib/providers";
import { errorText, isAuthError } from "@/lib/providers/errors";
import { createTokenReader, resolveTokenKey } from "./provider-account";
import { loadSettings, publishPlatforms, type WorkspaceSettings } from "./publish-due";
import type { Db, Step, StepSummary, TickContext } from "./types";

/**
 * Tracking's sync (ADR 0010): fetches every video on an account with its numbers now, keeps
 * platform_videos current and writes today's platform_video_days row for each (plus evenly
 * filled rows for days the scheduler missed).
 *
 * Runs from the tick for accounts not synced in the last hour (SYNC_EVERY_MS), a few per tick, and
 * from the Tracking page when it loads (refreshVideos, accounts older than 15 minutes).
 * Instagram: one call per 50 videos (insights through field expansion).
 */

/** Videos fetched per account (newest first). */
export const VIDEO_LIMIT = 300;
/** Accounts synced per tick. */
export const SYNC_BATCH = 3;
const MIN_CALL_MS = 3_000;
const CALL_TIMEOUT_MS = 15_000;
const RETRY_AFTER_MS = 15 * 60_000;
const LONG_RETRY_AFTER_MS = 60 * 60_000;
const CHUNK = 100;

export interface SyncDeps {
  instagram?: InstagramConfig | null;
  tokenKey?: Buffer | null;
}

export interface SyncAccount {
  id: string;
  workspace_id: string;
  platform: ProviderPlatform;
  platform_user_id: string | null;
}

export interface SyncResult {
  synced: number;
  videos: number;
  failed: number;
  flagged: number;
}

function chunks<T>(xs: readonly T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

function toCounts(i: MediaInsights): Counts {
  return {
    views: i.views,
    likes: i.likes,
    comments: i.comments,
    shares: i.shares,
    saves: i.saves,
  };
}

/** Broadcast's own posts on the account: the fallback list for a platform without listVideos. */
async function postedVideos(
  db: Db,
  a: SyncAccount,
): Promise<
  {
    id: string;
    caption: string;
    permalink: string | null;
    published_at: string | null;
    media_ig_id: string;
  }[]
> {
  const { data, error } = await db
    .from("posts")
    .select("id, caption, permalink, published_at, media_ig_id")
    .eq("workspace_id", a.workspace_id)
    .eq("account_id", a.id)
    .eq("status", "published")
    .not("media_ig_id", "is", null)
    .order("published_at", { ascending: false })
    .limit(VIDEO_LIMIT);
  if (error) throw new Error(`Loading posted videos failed: ${error.message}`);
  return data.flatMap((p) => (p.media_ig_id ? [{ ...p, media_ig_id: p.media_ig_id }] : []));
}

/**
 * Insights (ADR 0012): freezes a Broadcast post's numbers the first time a sync sees it past 24 h,
 * 72 h, 7 d and 28 d (`dueSnapshotAges`). Idempotent: one row per post and age, never overwritten.
 */
export async function captureSnapshots(
  db: Db,
  workspaceId: string,
  rows: readonly {
    external_id: string;
    post_id: string | null;
    published_at: string | null;
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saves: number | null;
  }[],
  videoIds: ReadonlyMap<string, string>,
  now: Date,
): Promise<number> {
  const candidates = rows.filter(
    (r): r is typeof r & { post_id: string; published_at: string } =>
      r.post_id !== null &&
      r.published_at !== null &&
      now.getTime() - new Date(r.published_at).getTime() >= AGE_MS["24h"],
  );
  if (!candidates.length) return 0;
  const captured = new Map<string, Set<string>>();
  for (const part of chunks(candidates.map((r) => r.post_id))) {
    const { data, error } = await db
      .from("post_snapshots")
      .select("post_id, age")
      .eq("workspace_id", workspaceId)
      .in("post_id", part);
    if (error) throw new Error(`Loading snapshots failed: ${error.message}`);
    for (const s of data)
      captured.set(s.post_id, (captured.get(s.post_id) ?? new Set()).add(s.age));
  }
  const inserts = candidates.flatMap((r) =>
    dueSnapshotAges({
      publishedAt: new Date(r.published_at),
      now,
      captured: captured.get(r.post_id) ?? new Set(),
    }).map((age) => ({
      workspace_id: workspaceId,
      post_id: r.post_id,
      video_id: videoIds.get(r.external_id) ?? null,
      age,
      published_at: r.published_at,
      captured_at: now.toISOString(),
      views: r.views,
      reach: r.reach,
      likes: r.likes,
      comments: r.comments,
      shares: r.shares,
      saves: r.saves,
    })),
  );
  for (const part of chunks(inserts)) {
    const { error } = await db
      .from("post_snapshots")
      .upsert(part, { onConflict: "post_id,age", ignoreDuplicates: true });
    if (error) throw new Error(`Saving snapshots failed: ${error.message}`);
  }
  return inserts.length;
}

/** Saves what the platform said about the account's videos. */
export async function saveVideos(
  db: Db,
  a: SyncAccount,
  videos: readonly PlatformVideo[],
  ws: WorkspaceSettings,
): Promise<number> {
  if (videos.length === 0) return 0;
  const today = followerDay(ws.now(), ws.timezone);
  const takenAt = ws.now().toISOString();

  const posts = await postedVideos(db, a);
  const postByExternal = new Map(posts.map((p) => [p.media_ig_id, p.id]));

  // What's stored now, so a metric the platform left out this time keeps its last value.
  const existing = new Map<string, Partial<Record<keyof MediaInsights, number | null>>>();
  for (const ids of chunks(videos.map((v) => v.externalId))) {
    const { data, error } = await db
      .from("platform_videos")
      .select("external_id, views, reach, likes, comments, shares, saves")
      .eq("workspace_id", a.workspace_id)
      .eq("account_id", a.id)
      .in("external_id", ids);
    if (error) throw new Error(`Loading tracked videos failed: ${error.message}`);
    for (const r of data) existing.set(r.external_id, r);
  }

  const rows = videos.map((v) => {
    const old = existing.get(v.externalId) ?? {};
    const pick = (k: keyof MediaInsights) => v.insights[k] ?? old[k] ?? null;
    return {
      workspace_id: a.workspace_id,
      account_id: a.id,
      platform: a.platform,
      external_id: v.externalId,
      post_id: postByExternal.get(v.externalId) ?? null,
      caption: v.caption,
      permalink: v.permalink,
      thumbnail_url: v.thumbnailUrl,
      published_at: v.publishedAt?.toISOString() ?? null,
      views: pick("views"),
      reach: pick("reach"),
      likes: pick("likes"),
      comments: pick("comments"),
      shares: pick("shares"),
      saves: pick("saves"),
      stats_at: takenAt,
    };
  });
  const ids = new Map<string, string>();
  for (const part of chunks(rows)) {
    const { data, error } = await db
      .from("platform_videos")
      .upsert(part, { onConflict: "account_id,external_id" })
      .select("id, external_id");
    if (error) throw new Error(`Saving tracked videos failed: ${error.message}`);
    for (const r of data) ids.set(r.external_id, r.id);
  }

  await captureSnapshots(db, a.workspace_id, rows, ids, ws.now());

  // Each video's latest day before today (within the window days are filled in for).
  const previous = new Map<string, { day: string; counts: Counts }>();
  for (const part of chunks([...ids.values()])) {
    const { data, error } = await db
      .from("platform_video_days")
      .select("video_id, day, views, likes, comments, shares, saves")
      .eq("workspace_id", a.workspace_id)
      .in("video_id", part)
      .lt("day", today)
      .gte("day", addDays(today, -(MAX_FILL_DAYS + 1)))
      .order("day", { ascending: false });
    if (error) throw new Error(`Loading tracked days failed: ${error.message}`);
    for (const r of data) {
      if (!previous.has(r.video_id)) previous.set(r.video_id, { day: r.day, counts: r });
    }
  }

  const days = videos.flatMap((v) => {
    const videoId = ids.get(v.externalId);
    // No views this time (the platform didn't say): keep yesterday's chain intact.
    if (!videoId || v.insights.views === null) return [];
    return dayRows({
      previous: previous.get(videoId) ?? null,
      publishedDay: v.publishedAt ? followerDay(v.publishedAt, ws.timezone) : null,
      today,
      current: toCounts(v.insights),
    }).map((r) => {
      const row: Record<string, unknown> = {
        workspace_id: a.workspace_id,
        video_id: videoId,
        day: r.day,
        measured: r.measured,
        taken_at: takenAt,
      };
      for (const k of COUNT_KEYS) {
        row[k] = r.counts[k];
        row[`${k}_gain`] = r.gains[k];
      }
      return row as {
        workspace_id: string;
        video_id: string;
        day: string;
      };
    });
  });
  for (const part of chunks(days, 500)) {
    const { error } = await db
      .from("platform_video_days")
      .upsert(part, { onConflict: "video_id,day" });
    if (error) throw new Error(`Saving tracked days failed: ${error.message}`);
  }
  return videos.length;
}

/**
 * Syncs the given accounts one after the other until `deadline`. A failure on one account is
 * logged, backs that account off and doesn't stop the others; lost access flags it Needs attention.
 */
export async function syncAccounts(
  db: Db,
  accounts: readonly SyncAccount[],
  options: SyncDeps & { deadline: number; realNow: () => Date },
): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, videos: 0, failed: 0, flagged: 0 };
  if (accounts.length === 0) return result;
  const instagram = options.instagram === undefined ? instagramConfigFromEnv() : options.instagram;
  const tokenKey = resolveTokenKey(options.tokenKey);
  const reader = createTokenReader(db, tokenKey);
  const fakeStore = createDbFakeStore(db);
  const settings = await loadSettings(db, [...new Set(accounts.map((a) => a.workspace_id))]);

  for (const a of accounts) {
    const left = options.deadline - options.realNow().getTime();
    if (left < MIN_CALL_MS) break;
    const ws = settings.get(a.workspace_id) ?? { now: options.realNow, timezone: "UTC" };
    try {
      const provider = providerFor(
        { platform: a.platform },
        {
          fakeStore,
          now: ws.now,
          instagram,
          timeoutMs: Math.max(1_000, Math.min(CALL_TIMEOUT_MS, left - 1_000)),
        },
      );
      const pa = await reader({
        id: a.id,
        workspaceId: a.workspace_id,
        platform: a.platform,
        platformUserId: a.platform_user_id,
      });
      let videos: PlatformVideo[];
      if (provider.listVideos) {
        videos = await provider.listVideos(pa, { limit: VIDEO_LIMIT });
      } else {
        videos = [];
        for (const p of await postedVideos(db, a)) {
          if (options.deadline - options.realNow().getTime() < MIN_CALL_MS) break;
          try {
            videos.push({
              externalId: p.media_ig_id,
              caption: p.caption,
              permalink: p.permalink,
              thumbnailUrl: null,
              publishedAt: p.published_at ? new Date(p.published_at) : null,
              insights: await provider.getMediaInsights(pa, p.media_ig_id),
            });
          } catch (err) {
            if (!(err instanceof ProviderError && err.code === "not_found")) throw err;
          }
        }
      }
      result.videos += await saveVideos(db, a, videos, ws);
      await db
        .from("social_accounts")
        .update({ videos_synced_at: options.realNow().toISOString(), videos_retry_at: null })
        .eq("workspace_id", a.workspace_id)
        .eq("id", a.id);
      result.synced += 1;
    } catch (err) {
      result.failed += 1;
      if (err instanceof TokenDecryptError) {
        console.error(`syncVideos: account ${a.id}: the token can't be decrypted.`);
      } else if (!(err instanceof ProviderError)) {
        console.error(`syncVideos: account ${a.id}:`, err);
      }
      if (isAuthError(err)) {
        result.flagged += 1;
        await flagAccount(db, {
          workspaceId: a.workspace_id,
          accountId: a.id,
          reason: err.userMessage,
          kind: "stats",
        });
      }
      const wait =
        err instanceof ProviderError && err.retryable && err.code !== "quota_exhausted"
          ? RETRY_AFTER_MS
          : LONG_RETRY_AFTER_MS;
      await db
        .from("social_accounts")
        .update({
          videos_retry_at: new Date(options.realNow().getTime() + wait).toISOString(),
        })
        .eq("workspace_id", a.workspace_id)
        .eq("id", a.id);
      await db.from("job_log").insert({
        workspace_id: a.workspace_id,
        kind: "videos",
        account_id: a.id,
        ok: false,
        message: errorText(err),
      });
    }
  }
  return result;
}

/**
 * Ready accounts whose videos are older than `staleMs` (never synced first), on the platforms this
 * deployment can reach, not backing off.
 */
export async function staleAccounts(
  db: Db,
  input: {
    staleMs: number;
    realNow: Date;
    workspaceIds?: readonly string[];
    limit: number;
    deps?: SyncDeps;
  },
): Promise<SyncAccount[]> {
  const deps = input.deps ?? {};
  const instagram = deps.instagram === undefined ? instagramConfigFromEnv() : deps.instagram;
  const platforms = publishPlatforms({ instagram, tokenKey: resolveTokenKey(deps.tokenKey) });
  const before = new Date(input.realNow.getTime() - input.staleMs).toISOString();
  const now = input.realNow.toISOString();
  let query = db
    .from("social_accounts")
    .select("id, workspace_id, platform, platform_user_id")
    .eq("status", "ready")
    .in("platform", platforms)
    .or(
      `and(or(videos_synced_at.is.null,videos_synced_at.lt.${before}),` +
        `or(videos_retry_at.is.null,videos_retry_at.lt.${now}))`,
    )
    .order("videos_synced_at", { ascending: true, nullsFirst: true })
    .limit(input.limit);
  if (input.workspaceIds) query = query.in("workspace_id", [...input.workspaceIds]);
  const { data, error } = await query;
  if (error) throw new Error(`Loading accounts to sync failed: ${error.message}`);
  return data;
}

export function createSyncVideos(deps: SyncDeps = {}): Step {
  return {
    name: "syncVideos",
    async run(ctx: TickContext): Promise<StepSummary> {
      const accounts = await staleAccounts(ctx.db, {
        staleMs: SYNC_EVERY_MS,
        realNow: ctx.realNow(),
        workspaceIds: ctx.workspaceIds,
        limit: SYNC_BATCH,
        deps,
      });
      return {
        ...(await syncAccounts(ctx.db, accounts, {
          ...deps,
          deadline: ctx.deadline,
          realNow: ctx.realNow,
        })),
      };
    },
  };
}

/** The tick's video sync step, configured from the environment. */
export const syncVideos: Step = createSyncVideos();
