/**
 * Insights (ADR 0012, The Explainer Playbook ch 10), pure: when a post's numbers are frozen
 * (snapshots at 24 h, 72 h, 7 d and 28 d), the rates computed from those raw counts (never stored),
 * medians by group, and the readings a session posts about them.
 */

export const SNAPSHOT_AGES = ["24h", "72h", "7d", "28d"] as const;
export type SnapshotAge = (typeof SNAPSHOT_AGES)[number];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const AGE_MS: Record<SnapshotAge, number> = {
  "24h": DAY_MS,
  "72h": 3 * DAY_MS,
  "7d": 7 * DAY_MS,
  "28d": 28 * DAY_MS,
};

/**
 * How long after an age a snapshot may still be taken. The sync runs hourly, so it is normally
 * minutes late; past this window (the sync was down, or the post was first seen later) the age is
 * skipped rather than filed with numbers from a much older post.
 */
export const AGE_GRACE_MS: Record<SnapshotAge, number> = {
  "24h": 6 * HOUR_MS,
  "72h": 12 * HOUR_MS,
  "7d": DAY_MS,
  "28d": 2 * DAY_MS,
};

export const AGE_LABELS: Record<SnapshotAge, string> = {
  "24h": "24 hours",
  "72h": "72 hours",
  "7d": "7 days",
  "28d": "28 days",
};

export function isSnapshotAge(v: unknown): v is SnapshotAge {
  return typeof v === "string" && (SNAPSHOT_AGES as readonly string[]).includes(v);
}

/** The ages to capture now: passed, inside their grace window, and not captured yet. */
export function dueSnapshotAges(input: {
  publishedAt: Date;
  now: Date;
  captured: ReadonlySet<string>;
}): SnapshotAge[] {
  const elapsed = input.now.getTime() - input.publishedAt.getTime();
  return SNAPSHOT_AGES.filter(
    (age) =>
      !input.captured.has(age) &&
      elapsed >= AGE_MS[age] &&
      elapsed < AGE_MS[age] + AGE_GRACE_MS[age],
  );
}

/** A snapshot's raw numbers as synced; null: the platform didn't report it. */
export interface SnapshotCounts {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  /** Average watch time in seconds. */
  avgWatchS: number | null;
  /** The platform's skip rate, 0–1 (share of views that swiped away in the first seconds). */
  skipRate: number | null;
  follows: number | null;
}

export const RATE_KEYS = [
  "watchPct",
  "skipRate",
  "sendsPerReach",
  "likesPerReach",
  "followsPer1kViews",
  "viewsPerViewer",
] as const;
export type RateKey = (typeof RATE_KEYS)[number];
export type Rates = Record<RateKey, number | null>;

/** Each rate with its denominator named, for column headers and the API. */
export const RATE_INFO: Record<RateKey, { label: string; denominator: string; api: string }> = {
  watchPct: { label: "Watch %", denominator: "avg watch ÷ length", api: "watch_pct" },
  skipRate: { label: "Skip rate", denominator: "per view", api: "skip_rate" },
  sendsPerReach: { label: "Sends", denominator: "per reach", api: "sends_per_reach" },
  likesPerReach: { label: "Likes", denominator: "per reach", api: "likes_per_reach" },
  followsPer1kViews: {
    label: "Follows",
    denominator: "per 1,000 views",
    api: "follows_per_1k_views",
  },
  viewsPerViewer: {
    label: "Views per viewer",
    denominator: "views ÷ reach",
    api: "views_per_viewer",
  },
};

function ratio(num: number | null, den: number | null, scale = 1): number | null {
  if (num === null || den === null || !Number.isFinite(num) || !Number.isFinite(den) || den <= 0)
    return null;
  return (num / den) * scale;
}

/**
 * The rates of one snapshot. A missing numerator or denominator (or a zero denominator) gives
 * null, shown as "n/a". `lengthS` is the posted video's length.
 */
export function computeRates(c: SnapshotCounts, lengthS: number | null): Rates {
  return {
    watchPct: ratio(c.avgWatchS, lengthS),
    skipRate: c.skipRate !== null && c.views !== null && c.views > 0 ? c.skipRate : null,
    sendsPerReach: ratio(c.shares, c.reach),
    likesPerReach: ratio(c.likes, c.reach),
    followsPer1kViews: ratio(c.follows, c.views, 1000),
    viewsPerViewer: ratio(c.views, c.reach),
  };
}

/** A rate for display: percentages for shares of a whole, "n/a" when it can't be computed. */
export function formatRate(key: RateKey, v: number | null): string {
  if (v === null) return "n/a";
  switch (key) {
    case "followsPer1kViews":
      return v.toFixed(1);
    case "viewsPerViewer":
      return v.toFixed(2);
    default:
      return `${(v * 100).toFixed(v < 0.1 ? 2 : 1)}%`;
  }
}

/** The median of the known values; null when there are none. */
export function median(values: readonly (number | null)[]): number | null {
  const xs = values
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? (xs[mid] ?? null) : ((xs[mid - 1] ?? 0) + (xs[mid] ?? 0)) / 2;
}

export interface GroupMedian {
  key: string;
  /** Videos in the group (with a snapshot at that age). */
  count: number;
  medians: Rates;
}

/** Median rates per group (hook technique, structure, style, routine); rows without one are left out. */
export function groupMedians<T extends { rates: Rates }>(
  rows: readonly T[],
  keyOf: (row: T) => string | null,
): GroupMedian[] {
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      key,
      count: list.length,
      medians: Object.fromEntries(
        RATE_KEYS.map((rk) => [rk, median(list.map((r) => r.rates[rk]))]),
      ) as Rates,
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** Each account's medians at each age, keyed `${accountId}:${age}` (a video's same-age peers). */
export function accountMediansFor(
  rows: readonly { accountId: string; age: string; rates: Rates }[],
): Map<string, Rates> {
  const out = new Map<string, Rates>();
  for (const g of groupMedians(rows, (r) => `${r.accountId}:${r.age}`)) out.set(g.key, g.medians);
  return out;
}

/** Rates in the API's snake_case, rounded to 4 decimals. */
export function ratesJson(r: Rates): Record<string, number | null> {
  return Object.fromEntries(
    RATE_KEYS.map((k) => {
      const v = r[k];
      return [RATE_INFO[k].api, v === null ? null : Math.round(v * 10_000) / 10_000];
    }),
  );
}

// ───────────────────────────── the planner's stats ─────────────────────────────

/** The age the planner's stats compare at (contracts: medians at 7 d). */
export const PLANNER_AGE: SnapshotAge = "7d";

export interface PlannerStatRow {
  technique: string | null;
  structure: string | null;
  style: string | null;
  routine: string | null;
  rates: Rates;
}

export interface PlannerStat {
  key: string;
  count: number;
  median_watch_pct: number | null;
  median_skip_rate: number | null;
  median_sends_per_reach: number | null;
}

function plannerStats(groups: GroupMedian[]): PlannerStat[] {
  const r4 = (v: number | null) => (v === null ? null : Math.round(v * 10_000) / 10_000);
  return groups.map((g) => ({
    key: g.key,
    count: g.count,
    median_watch_pct: r4(g.medians.watchPct),
    median_skip_rate: r4(g.medians.skipRate),
    median_sends_per_reach: r4(g.medians.sendsPerReach),
  }));
}

/** The plan brief's `insights.stats`: median watch %, skip rate and sends per reach per group. */
export function plannerInsightStats(rows: readonly PlannerStatRow[]): {
  by_technique: PlannerStat[];
  by_structure: PlannerStat[];
  by_style: PlannerStat[];
  by_routine: PlannerStat[];
} {
  return {
    by_technique: plannerStats(groupMedians(rows, (r) => r.technique)),
    by_structure: plannerStats(groupMedians(rows, (r) => r.structure)),
    by_style: plannerStats(groupMedians(rows, (r) => r.style)),
    by_routine: plannerStats(groupMedians(rows, (r) => r.routine)),
  };
}

// ───────────────────────────── readings ─────────────────────────────

export const READING_MAX_ITEMS = 6;
export const READING_MAX_CHARS = 300;

/**
 * Readings describe and guess; they never claim a cause (Playbook ch 10: one video can't show
 * what caused its numbers). These phrases are refused.
 */
const CAUSAL =
  /\b(caused|causes|causing|drove|driven|because of|made (it|this|the video) go viral)\b/i;

export interface Reading {
  postId: string;
  age: SnapshotAge;
  observed: string[];
  hypotheses: string[];
}

export type ReadingParse =
  | { ok: true; reading: Reading }
  | { ok: false; error: "bad_reading" | "causal_claim"; message: string };

function lines(
  v: unknown,
  field: string,
): { ok: true; lines: string[] } | { ok: false; message: string } {
  if (v === undefined || v === null) return { ok: true, lines: [] };
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string"))
    return { ok: false, message: `${field} must be a list of strings.` };
  const out = (v as string[]).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (out.length > READING_MAX_ITEMS)
    return {
      ok: false,
      message: `${field} has ${out.length} entries (at most ${READING_MAX_ITEMS}).`,
    };
  const long = out.findIndex((x) => x.length > READING_MAX_CHARS);
  if (long >= 0)
    return {
      ok: false,
      message: `${field}[${long}] is ${out[long]?.length} characters (at most ${READING_MAX_CHARS}).`,
    };
  return { ok: true, lines: out };
}

/** Validates `POST /api/insights/readings` (docs/factory-api.md → Insights readings). */
export function parseReading(body: unknown): ReadingParse {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { ok: false, error: "bad_reading", message: "The body must be a JSON object." };
  const b = body as Record<string, unknown>;
  if (typeof b.post_id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.post_id))
    return { ok: false, error: "bad_reading", message: "post_id must be a post's id (a UUID)." };
  if (!isSnapshotAge(b.age))
    return {
      ok: false,
      error: "bad_reading",
      message: `age must be one of ${SNAPSHOT_AGES.join(", ")}.`,
    };
  const observed = lines(b.observed, "observed");
  if (!observed.ok) return { ok: false, error: "bad_reading", message: observed.message };
  const hypotheses = lines(b.hypotheses, "hypotheses");
  if (!hypotheses.ok) return { ok: false, error: "bad_reading", message: hypotheses.message };
  if (!observed.lines.length)
    return { ok: false, error: "bad_reading", message: "observed needs at least one line." };
  for (const [field, list] of [
    ["observed", observed.lines],
    ["hypotheses", hypotheses.lines],
  ] as const) {
    const i = list.findIndex((x) => CAUSAL.test(x));
    if (i >= 0) {
      const word = CAUSAL.exec(list[i] ?? "")?.[0] ?? "";
      return {
        ok: false,
        error: "causal_claim",
        message: `${field}[${i}] claims a cause ("${word}"). Say what was seen, or what might explain it, without causal verbs.`,
      };
    }
  }
  return {
    ok: true,
    reading: {
      postId: b.post_id,
      age: b.age,
      observed: observed.lines,
      hypotheses: hypotheses.lines,
    },
  };
}

/** The Sandbox's fake readings session: canned lines from the numbers, never causal. */
export function fakeReading(input: {
  age: SnapshotAge;
  rates: Rates;
  accountMedians: Rates;
  technique: string | null;
}): { observed: string[]; hypotheses: string[] } {
  const observed: string[] = [];
  for (const key of ["sendsPerReach", "likesPerReach", "viewsPerViewer"] as const) {
    const v = input.rates[key];
    const m = input.accountMedians[key];
    if (v === null) continue;
    const info = RATE_INFO[key];
    const cmp = m === null ? "" : v > m ? ", above" : v < m ? ", below" : ", level with";
    observed.push(
      `${info.label} ${info.denominator} at ${AGE_LABELS[input.age]}: ${formatRate(key, v)}${
        m === null ? "" : `${cmp} the account's median of ${formatRate(key, m)}`
      }.`,
    );
  }
  if (!observed.length) observed.push(`No rates could be computed at ${AGE_LABELS[input.age]}.`);
  return {
    observed,
    hypotheses: [
      input.technique
        ? `The "${input.technique}" hook may suit this account; more videos with it would tell.`
        : "Too few videos to compare yet.",
    ],
  };
}
