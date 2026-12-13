import "server-only";
import { configuredAppOrigin } from "@/lib/app-url";
import type { Db } from "@/lib/db/factory";
import { workspaceKindOf } from "@/lib/db/workspaces";
import {
  AGE_LABELS,
  fakeReading,
  plannerInsightStats,
  PLANNER_AGE,
  RATE_INFO,
  RATE_KEYS,
  ratesJson,
  type Rates,
  type Reading,
} from "@/lib/domain/insights";
import { fireInsights } from "@/lib/factory/runner";
import { mintInsightsToken } from "@/lib/factory/tokens";
import { accountMedians, loadInsightRows, type InsightRow } from "./data";

/**
 * The readings loop (ADR 0012): once a day, when snapshots are waiting for a reading, Broadcast
 * fires one readings session through the routines trigger (an insights-scoped token); the session
 * reads `GET /api/insights/due` and posts each reading. In the Sandbox a fake runner writes canned
 * readings at once, so nothing is fired.
 */

/** At most one readings run a day per workspace (a run counts whatever it did). */
export const READINGS_EVERY_MS = 20 * 60 * 60 * 1000;

const countsJson = (r: InsightRow) => ({
  views: r.counts.views,
  reach: r.counts.reach,
  likes: r.counts.likes,
  comments: r.counts.comments,
  shares: r.counts.shares,
  saves: r.counts.saves,
  avg_watch_s: r.counts.avgWatchS,
  skip_rate: r.counts.skipRate,
  follows: r.counts.follows,
});

/** `GET /api/insights/due`: every snapshot without a reading, with what a reading needs. */
export async function dueReadings(db: Db, ws: string) {
  const rows = await loadInsightRows(db, ws);
  const medians = accountMedians(rows);
  const counts = new Map<string, number>();
  for (const r of rows)
    counts.set(`${r.accountId}:${r.age}`, (counts.get(`${r.accountId}:${r.age}`) ?? 0) + 1);
  const due = rows.filter((r) => !r.reading);
  return {
    // Every rate's denominator, so a reading can name it.
    rates: Object.fromEntries(
      RATE_KEYS.map((k) => [
        RATE_INFO[k].api,
        `${RATE_INFO[k].label} (${RATE_INFO[k].denominator})`,
      ]),
    ),
    due: due.map((r) => {
      const m = medians.get(`${r.accountId}:${r.age}`);
      return {
        post_id: r.postId,
        age: r.age,
        captured_at: r.capturedAt,
        published_at: r.publishedAt,
        post: { account: `@${r.handle}`, caption: r.caption, permalink: r.permalink },
        video: {
          id: r.productionId,
          title: r.title,
          hook: r.hook,
          script: r.script,
          hook_technique: r.technique,
          structure: r.structure,
          style: r.style,
          routine: r.routineName,
          length_s: r.lengthS,
          recipe: r.recipe,
        },
        counts: countsJson(r),
        rates: ratesJson(r.rates),
        account_medians: {
          videos: counts.get(`${r.accountId}:${r.age}`) ?? 0,
          ...(m ? ratesJson(m) : {}),
        },
      };
    }),
  };
}

export type SaveReadingResult = { ok: true } | { ok: false; status: 404; message: string };

/** Saves (or replaces) the reading of one snapshot of this workspace. */
export async function saveReading(db: Db, ws: string, r: Reading): Promise<SaveReadingResult> {
  const { data, error } = await db
    .from("post_snapshots")
    .select("id")
    .eq("workspace_id", ws)
    .eq("post_id", r.postId)
    .eq("age", r.age)
    .maybeSingle();
  if (error) throw new Error(`Loading the snapshot failed: ${error.message}`);
  if (!data)
    return {
      ok: false,
      status: 404,
      message: `There's no ${AGE_LABELS[r.age]} snapshot of that post. Use one from GET /api/insights/due.`,
    };
  const { error: e } = await db.from("post_readings").upsert(
    {
      workspace_id: ws,
      post_id: r.postId,
      age: r.age,
      observed: r.observed,
      hypotheses: r.hypotheses,
    },
    { onConflict: "post_id,age" },
  );
  if (e) throw new Error(`Saving the reading failed: ${e.message}`);
  return { ok: true };
}

export type ReadingsRun =
  | { kind: "none" }
  | { kind: "skipped"; lastAt: string }
  | { kind: "fake"; written: number }
  | { kind: "session"; sessionUrl: string; due: number }
  | { kind: "manual"; prompt: string; reason: string; due: number }
  | { kind: "error"; message: string; due: number };

/**
 * Runs the readings loop for one workspace if snapshots are due and (unless `force`) no run
 * happened in the last day. `realNow` is the real clock: runs are spaced in real time.
 */
export async function runReadings(
  db: Db,
  ws: string,
  opts: { force?: boolean; realNow?: Date; appUrl?: string | null } = {},
): Promise<ReadingsRun> {
  const realNow = opts.realNow ?? new Date();
  if (!opts.force) {
    const { data: last, error } = await db
      .from("insights_runs")
      .select("created_at")
      .eq("workspace_id", ws)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Loading readings runs failed: ${error.message}`);
    if (last && realNow.getTime() - new Date(last.created_at).getTime() < READINGS_EVERY_MS)
      return { kind: "skipped", lastAt: last.created_at };
  }
  const rows = await loadInsightRows(db, ws);
  const due = rows.filter((r) => !r.reading);
  if (!due.length) return { kind: "none" };

  const record = async (row: {
    kind: "session" | "manual" | "fake" | "error";
    session_url?: string | null;
    message?: string | null;
  }) => {
    const { error } = await db
      .from("insights_runs")
      .insert({ workspace_id: ws, due: due.length, ...row });
    if (error) throw new Error(`Recording the readings run failed: ${error.message}`);
  };

  if (workspaceKindOf(ws) === "sandbox") {
    const medians = accountMedians(rows);
    for (const r of due) {
      const lines = fakeReading({
        age: r.age,
        rates: r.rates,
        accountMedians: medians.get(`${r.accountId}:${r.age}`) ?? r.rates,
        technique: r.techniqueLabel,
      });
      const saved = await saveReading(db, ws, {
        postId: r.postId,
        age: r.age,
        observed: lines.observed,
        hypotheses: lines.hypotheses,
      });
      if (!saved.ok) throw new Error(saved.message);
    }
    await record({ kind: "fake", message: `The fake runner wrote ${due.length} readings.` });
    return { kind: "fake", written: due.length };
  }

  const token = await mintInsightsToken({ db, workspaceId: ws });
  const appUrl = opts.appUrl ?? configuredAppOrigin() ?? "http://localhost:3000";
  const result = await fireInsights({ appUrl, token });
  if (result.kind === "session") {
    await record({ kind: "session", session_url: result.sessionUrl });
    return { kind: "session", sessionUrl: result.sessionUrl, due: due.length };
  }
  if (result.kind === "manual") {
    await record({ kind: "manual", message: result.reason });
    return { kind: "manual", prompt: result.prompt, reason: result.reason, due: due.length };
  }
  await record({ kind: "error", message: result.message });
  return { kind: "error", message: result.message, due: due.length };
}

/** The latest readings run, for the Insights header. */
export async function lastReadingsRun(db: Db, ws: string) {
  const { data, error } = await db
    .from("insights_runs")
    .select("kind, due, session_url, message, created_at")
    .eq("workspace_id", ws)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Loading readings runs failed: ${error.message}`);
  return data;
}

/**
 * The routine planner brief's `insights` (contracts: the latest 20 readings, newest first, and
 * median watch %, skip rate and sends per reach at 7 d by technique, structure, style and routine).
 */
export async function plannerInsights(db: Db, ws: string) {
  const rows = await loadInsightRows(db, ws);
  const readings = rows
    .filter((r): r is InsightRow & { reading: NonNullable<InsightRow["reading"]> } =>
      Boolean(r.reading),
    )
    .sort((a, b) => b.reading.createdAt.localeCompare(a.reading.createdAt))
    .slice(0, 20)
    .map((r) => ({
      post_id: r.postId,
      title: r.title,
      account: `@${r.handle}`,
      age: r.age,
      hook_technique: r.technique,
      structure: r.structure,
      style: r.style,
      routine: r.routineName,
      observed: r.reading.observed,
      hypotheses: r.reading.hypotheses,
      created_at: r.reading.createdAt,
    }));
  const at = rows.filter((r) => r.age === PLANNER_AGE);
  return {
    readings,
    stats: plannerInsightStats(
      at.map((r) => ({
        technique: r.technique,
        structure: r.structure,
        style: r.style,
        routine: r.routineName,
        rates: r.rates satisfies Rates,
      })),
    ),
  };
}
