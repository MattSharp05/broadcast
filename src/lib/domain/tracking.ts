/**
 * Tracking (ADR 0010): the day rows a fetch of a video's lifetime numbers turns into, and the
 * numbers the Tracking page shows (daily views first). Pure; no I/O.
 *
 * Days are ISO dates (YYYY-MM-DD) in the workspace's timezone.
 */

export const COUNT_KEYS = ["views", "likes", "comments", "shares", "saves"] as const;
export type CountKey = (typeof COUNT_KEYS)[number];
export type Counts = Record<CountKey, number | null>;

/** A day row as stored in platform_video_days. */
export interface DayRow {
  day: string;
  counts: Counts;
  /** What the video gained since the day before; null when not known (see dayRows). */
  gains: Counts;
  /** false: filled in between two fetches. */
  measured: boolean;
}

/** The longest gap filled in between two fetches; older gaps all land on the fetch day. */
export const MAX_FILL_DAYS = 31;

const DAY_MS = 86_400_000;

export function addDays(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + n * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Every day from `from` to `to`, inclusive. */
export function dayRange(from: string, to: string): string[] {
  const n = daysBetween(from, to);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

function nulls(): Counts {
  return { views: null, likes: null, comments: null, shares: null, saves: null };
}

function gain(now: number | null, before: number | null): number | null {
  if (now === null || before === null) return null;
  return Math.max(0, now - before);
}

/**
 * The rows to write after fetching a video's lifetime numbers on `today`.
 *
 * - `previous` is the video's latest row before today (null when there is none).
 * - First fetch: the gains are the full numbers when the video was published yesterday or today
 *   (nothing was missed), else null: its views came before tracking began and aren't counted as
 *   today's.
 * - A gap of several days (the scheduler was down): the days in between are filled in evenly
 *   (measured false), so one fetch doesn't show up as one huge day.
 */
export function dayRows(input: {
  previous: { day: string; counts: Counts } | null;
  publishedDay: string | null;
  today: string;
  current: Counts;
}): DayRow[] {
  const { previous, publishedDay, today, current } = input;
  if (!previous || previous.day >= today) {
    const fresh = publishedDay !== null && daysBetween(publishedDay, today) <= 1;
    return [
      { day: today, counts: current, gains: fresh ? { ...current } : nulls(), measured: true },
    ];
  }
  const gap = daysBetween(previous.day, today);
  const rows: DayRow[] = [];
  let before = previous.counts;
  if (gap > 1 && gap <= MAX_FILL_DAYS) {
    for (let k = 1; k < gap; k += 1) {
      const counts = nulls();
      for (const key of COUNT_KEYS) {
        const a = previous.counts[key];
        const b = current[key];
        counts[key] = a === null || b === null ? null : Math.round(a + ((b - a) * k) / gap);
      }
      const gains = nulls();
      for (const key of COUNT_KEYS) gains[key] = gain(counts[key], before[key]);
      rows.push({ day: addDays(previous.day, k), counts, gains, measured: false });
      before = counts;
    }
  }
  const gains = nulls();
  for (const key of COUNT_KEYS) gains[key] = gain(current[key], before[key]);
  rows.push({ day: today, counts: current, gains, measured: true });
  return rows;
}

// ───────────────────────────── the page ─────────────────────────────

export const RANGES = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "28d", label: "Last 28 days", days: 28 },
  { id: "90d", label: "Last 90 days", days: 90 },
  { id: "365d", label: "Last 12 months", days: 365 },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];

export function parseRange(value: string | null | undefined): RangeId {
  return RANGES.find((r) => r.id === value)?.id ?? "28d";
}

/** The range's first and last day (today included), and the same length just before it. */
export function rangeDays(range: RangeId, today: string) {
  const days = RANGES.find((r) => r.id === range)?.days ?? 28;
  const from = addDays(today, -(days - 1));
  return {
    from,
    to: today,
    prevFrom: addDays(from, -days),
    prevTo: addDays(from, -1),
    days,
  };
}

/** One day's gains, summed over the accounts in view. */
export interface DayTotal {
  day: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  /** Videos the accounts published that day. */
  posts: number;
}

export interface TrackingSummary {
  /** Every day of the range, oldest first (0 for a day without numbers). */
  series: DayTotal[];
  total: DayTotal;
  today: number;
  yesterday: number;
  /** Today against the average full day of the range: +0.25 is 25% above. null without data. */
  todayVsAverage: number | null;
  /** Mean over the range's full days (today is still running, so it's left out). */
  averageDaily: number;
  /** The last 7 full days' average. */
  average7: number;
  best: { day: string; views: number } | null;
  /** Total views against the period just before; null when that period has none. */
  change: number | null;
  /** (likes + comments + shares + saves) / views over the range; null without views. */
  engagementRate: number | null;
  /** Full days in a row (ending yesterday) above the range's average. */
  streak: number;
  /** Videos published a day, over the range's full days (like averageDaily). */
  postsPerDay: number;
  /** Days of the range with at least one video published. */
  postingDays: number;
}

function zero(day: string): DayTotal {
  return { day, views: 0, likes: 0, comments: 0, shares: 0, saves: 0, posts: 0 };
}

/** Sums per-account day rows into one total per day. */
export function sumByDay(rows: readonly DayTotal[]): Map<string, DayTotal> {
  const out = new Map<string, DayTotal>();
  for (const r of rows) {
    const t = out.get(r.day) ?? zero(r.day);
    t.views += r.views;
    t.likes += r.likes;
    t.comments += r.comments;
    t.shares += r.shares;
    t.saves += r.saves;
    t.posts += r.posts;
    out.set(r.day, t);
  }
  return out;
}

export function summarize(input: {
  rows: readonly DayTotal[];
  previousRows: readonly DayTotal[];
  from: string;
  to: string;
}): TrackingSummary {
  const byDay = sumByDay(input.rows);
  const series = dayRange(input.from, input.to).map((d) => byDay.get(d) ?? zero(d));
  const total = zero(input.to);
  for (const d of series) {
    total.views += d.views;
    total.likes += d.likes;
    total.comments += d.comments;
    total.shares += d.shares;
    total.saves += d.saves;
    total.posts += d.posts;
  }
  const today = series.at(-1)?.views ?? 0;
  const yesterday = series.at(-2)?.views ?? 0;
  const full = series.slice(0, -1);
  const mean = (xs: readonly DayTotal[]) =>
    xs.length === 0 ? 0 : xs.reduce((s, d) => s + d.views, 0) / xs.length;
  const averageDaily = full.length > 0 ? mean(full) : today;
  let best: TrackingSummary["best"] = null;
  for (const d of series) {
    if (d.views > 0 && (!best || d.views > best.views)) best = { day: d.day, views: d.views };
  }
  const previous = input.previousRows.reduce((s, r) => s + r.views, 0);
  const engaged = total.likes + total.comments + total.shares + total.saves;
  let streak = 0;
  for (let i = full.length - 1; i >= 0 && averageDaily > 0; i -= 1) {
    if ((full[i]?.views ?? 0) > averageDaily) streak += 1;
    else break;
  }
  return {
    series,
    total,
    today,
    yesterday,
    todayVsAverage: averageDaily > 0 ? today / averageDaily - 1 : null,
    averageDaily,
    average7: mean(full.slice(-7)),
    best,
    change: previous > 0 ? total.views / previous - 1 : null,
    engagementRate: total.views > 0 ? engaged / total.views : null,
    streak,
    postsPerDay:
      full.length > 0
        ? full.reduce((s, d) => s + d.posts, 0) / full.length
        : (series.at(-1)?.posts ?? 0),
    postingDays: series.filter((d) => d.posts > 0).length,
  };
}

/**
 * Views a video: lifetime views of the videos posted in the period (null views, not fetched
 * yet, are left out). The median shows the typical video when one goes viral.
 */
export function viewsPerVideo(views: readonly (number | null)[]): {
  videos: number;
  average: number | null;
  median: number | null;
} {
  const known = views.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (known.length === 0) return { videos: 0, average: null, median: null };
  const mid = Math.floor(known.length / 2);
  const median =
    known.length % 2 === 1 ? (known[mid] ?? 0) : ((known[mid - 1] ?? 0) + (known[mid] ?? 0)) / 2;
  return {
    videos: known.length,
    average: known.reduce((s, v) => s + v, 0) / known.length,
    median,
  };
}

/** "Updated 3 min ago" for the page header. */
export function freshness(syncedAt: Date | null, now: Date): string {
  if (!syncedAt) return "Not updated yet";
  const min = Math.max(0, Math.round((now.getTime() - syncedAt.getTime()) / 60_000));
  if (min < 1) return "Updated just now";
  if (min < 60) return `Updated ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `Updated ${h} h ago`;
  return `Updated ${Math.round(h / 24)} days ago`;
}

/** How often the background sync refreshes an account, and how stale a page load accepts. */
export const SYNC_EVERY_MS = 60 * 60_000;
export const REFRESH_ON_LOAD_AFTER_MS = 15 * 60_000;
