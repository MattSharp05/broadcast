import "server-only";
import type { Db } from "@/lib/db/factory";
import { hookLabel } from "@/lib/domain/factory/hook-types";
import { stylePack } from "@/lib/domain/factory/styles";
import { structureLabel } from "@/lib/domain/factory/structures";
import {
  accountMediansFor,
  computeRates,
  isSnapshotAge,
  type Rates,
  type SnapshotAge,
  type SnapshotCounts,
} from "@/lib/domain/insights";

/**
 * Insights reads (ADR 0012): each snapshot with its post, the video behind it (recipe, script,
 * hook technique, structure, style, routine), its rates and its reading. Used by the Insights tab,
 * `GET /api/insights/due`, the readings runner and the planner brief. Every query is scoped by
 * workspace_id.
 */

export interface InsightReading {
  observed: string[];
  hypotheses: string[];
  createdAt: string;
}

export interface InsightRow {
  postId: string;
  age: SnapshotAge;
  capturedAt: string;
  publishedAt: string;
  accountId: string;
  handle: string;
  caption: string;
  permalink: string | null;
  productionId: string | null;
  title: string;
  hook: string | null;
  script: string[];
  technique: string | null;
  techniqueLabel: string | null;
  structure: string | null;
  structureLabel: string | null;
  style: string | null;
  styleLabel: string | null;
  routineId: string | null;
  routineName: string | null;
  recipe: unknown;
  /** The posted video's length in seconds (the watch % denominator). */
  lengthS: number | null;
  counts: SnapshotCounts;
  rates: Rates;
  reading: InsightReading | null;
}

const CHUNK = 100;

function chunks<T>(xs: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK));
  return out;
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);

function scriptOf(script: unknown): {
  hook: string | null;
  lines: string[];
  technique: string | null;
  structure: string | null;
} {
  const s = (script ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    hook: str(s.hook),
    lines: Array.isArray(s.lines)
      ? s.lines
          .map((l) => (l as { text?: unknown } | null)?.text)
          .filter((t): t is string => typeof t === "string")
      : [],
    technique: str(s.hook_technique),
    structure: str(s.structure),
  };
}

/**
 * Snapshots with everything around them, newest capture first. `age` narrows to one age;
 * `withoutReading` to snapshots no reading answers yet; `since` to captures after a time.
 */
export async function loadInsightRows(
  db: Db,
  ws: string,
  opts: { age?: SnapshotAge; withoutReading?: boolean; limit?: number } = {},
): Promise<InsightRow[]> {
  let q = db
    .from("post_snapshots")
    .select(
      "post_id, age, captured_at, published_at, views, reach, likes, comments, shares, saves, avg_watch_s, skip_rate, follows",
    )
    .eq("workspace_id", ws)
    .order("captured_at", { ascending: false })
    .limit(opts.limit ?? 2000);
  if (opts.age) q = q.eq("age", opts.age);
  const { data: snaps, error } = await q;
  if (error) throw new Error(`Loading snapshots failed: ${error.message}`);
  if (!snaps.length) return [];

  const postIds = [...new Set(snaps.map((s) => s.post_id))];
  const posts = new Map<
    string,
    { account_id: string; media_id: string; caption: string; permalink: string | null }
  >();
  const productions = new Map<
    string,
    {
      id: string;
      title: string;
      style: string | null;
      script: unknown;
      routine_id: string | null;
    }
  >();
  const readings = new Map<string, InsightReading>();
  for (const part of chunks(postIds)) {
    const [p, prod, r] = await Promise.all([
      db
        .from("posts")
        .select("id, account_id, media_id, caption, permalink")
        .eq("workspace_id", ws)
        .in("id", part),
      db
        .from("productions")
        .select("id, title, style, script, routine_id, post_id")
        .eq("workspace_id", ws)
        .in("post_id", part),
      db
        .from("post_readings")
        .select("post_id, age, observed, hypotheses, created_at")
        .eq("workspace_id", ws)
        .in("post_id", part),
    ]);
    if (p.error) throw new Error(`Loading posts failed: ${p.error.message}`);
    if (prod.error) throw new Error(`Loading videos failed: ${prod.error.message}`);
    if (r.error) throw new Error(`Loading readings failed: ${r.error.message}`);
    for (const row of p.data) posts.set(row.id, row);
    for (const row of prod.data) if (row.post_id) productions.set(row.post_id, row);
    for (const row of r.data)
      readings.set(`${row.post_id}:${row.age}`, {
        observed: row.observed,
        hypotheses: row.hypotheses,
        createdAt: row.created_at,
      });
  }

  const mediaIds = [...new Set([...posts.values()].map((p) => p.media_id))];
  const accountIds = [...new Set([...posts.values()].map((p) => p.account_id))];
  const routineIds = [
    ...new Set([...productions.values()].flatMap((p) => (p.routine_id ? [p.routine_id] : []))),
  ];
  const media = new Map<string, { duration_s: number | null; recipe: unknown }>();
  for (const part of chunks(mediaIds)) {
    const { data, error: e } = await db
      .from("media_assets")
      .select("id, duration_s, recipe")
      .eq("workspace_id", ws)
      .in("id", part);
    if (e) throw new Error(`Loading media failed: ${e.message}`);
    for (const m of data) media.set(m.id, { duration_s: num(m.duration_s), recipe: m.recipe });
  }
  const [accounts, routines] = await Promise.all([
    accountIds.length
      ? db.from("social_accounts").select("id, handle").eq("workspace_id", ws).in("id", accountIds)
      : Promise.resolve({ data: [], error: null }),
    routineIds.length
      ? db.from("routines").select("id, name").eq("workspace_id", ws).in("id", routineIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (accounts.error) throw new Error(`Loading accounts failed: ${accounts.error.message}`);
  if (routines.error) throw new Error(`Loading routines failed: ${routines.error.message}`);
  const handles = new Map(accounts.data.map((a) => [a.id, a.handle]));
  const routineNames = new Map(routines.data.map((r) => [r.id, r.name]));

  const rows: InsightRow[] = [];
  for (const s of snaps) {
    if (!isSnapshotAge(s.age)) continue;
    const post = posts.get(s.post_id);
    if (!post) continue;
    const reading = readings.get(`${s.post_id}:${s.age}`) ?? null;
    if (opts.withoutReading && reading) continue;
    const prod = productions.get(s.post_id) ?? null;
    const m = media.get(post.media_id);
    const recipe = (m?.recipe ?? null) as Record<string, unknown> | null;
    const script = scriptOf(prod?.script);
    const fromRecipe = (k: string): string | null => {
      const v = recipe?.[k];
      return typeof v === "string" && v ? v : null;
    };
    const technique = script.technique ?? fromRecipe("hook_technique");
    const structure = script.structure ?? fromRecipe("structure");
    const style = prod?.style ?? fromRecipe("style");
    const counts: SnapshotCounts = {
      views: num(s.views),
      reach: num(s.reach),
      likes: num(s.likes),
      comments: num(s.comments),
      shares: num(s.shares),
      saves: num(s.saves),
      avgWatchS: num(s.avg_watch_s),
      skipRate: num(s.skip_rate),
      follows: num(s.follows),
    };
    const lengthS = m?.duration_s ?? null;
    rows.push({
      postId: s.post_id,
      age: s.age,
      capturedAt: s.captured_at,
      publishedAt: s.published_at,
      accountId: post.account_id,
      handle: handles.get(post.account_id) ?? "",
      caption: post.caption,
      permalink: post.permalink,
      productionId: prod?.id ?? null,
      title: (prod?.title ?? "").trim() || (post.caption.split("\n")[0] ?? "").trim() || "Untitled",
      hook: script.hook ?? fromRecipe("hook"),
      script: script.lines,
      technique,
      techniqueLabel: hookLabel(technique),
      structure,
      structureLabel: structureLabel(structure),
      style,
      styleLabel: style ? (stylePack(style)?.label ?? style) : null,
      routineId: prod?.routine_id ?? null,
      routineName: prod?.routine_id ? (routineNames.get(prod.routine_id) ?? null) : null,
      recipe: m?.recipe ?? null,
      lengthS,
      counts,
      rates: computeRates(counts, lengthS),
      reading,
    });
  }
  return rows;
}

/** The account's medians at each age (for "the same-age medians for the account"). */
export function accountMedians(rows: readonly InsightRow[]): Map<string, Rates> {
  return accountMediansFor(rows);
}
