import { describe, expect, it } from "vitest";
import {
  computeRates,
  dueSnapshotAges,
  fakeReading,
  formatRate,
  groupMedians,
  median,
  parseReading,
  plannerInsightStats,
  ratesJson,
  type Rates,
  type SnapshotCounts,
} from "./insights";

const H = 60 * 60 * 1000;
const published = new Date("2026-12-01T12:00:00Z");
const at = (hours: number) => new Date(published.getTime() + hours * H);

const counts = (over: Partial<SnapshotCounts> = {}): SnapshotCounts => ({
  views: 1000,
  reach: 800,
  likes: 40,
  comments: 5,
  shares: 8,
  saves: 6,
  avgWatchS: null,
  skipRate: null,
  follows: null,
  ...over,
});

describe("dueSnapshotAges", () => {
  it("captures an age once it passes, within its grace window, once", () => {
    expect(dueSnapshotAges({ publishedAt: published, now: at(23.9), captured: new Set() })).toEqual(
      [],
    );
    expect(dueSnapshotAges({ publishedAt: published, now: at(24.2), captured: new Set() })).toEqual(
      ["24h"],
    );
    expect(
      dueSnapshotAges({ publishedAt: published, now: at(24.2), captured: new Set(["24h"]) }),
    ).toEqual([]);
    expect(dueSnapshotAges({ publishedAt: published, now: at(73), captured: new Set() })).toEqual([
      "72h",
    ]);
  });
  it("skips an age whose window passed (the sync was down)", () => {
    expect(dueSnapshotAges({ publishedAt: published, now: at(31), captured: new Set() })).toEqual(
      [],
    );
    expect(
      dueSnapshotAges({ publishedAt: published, now: at(28 * 24 + 1), captured: new Set() }),
    ).toEqual(["28d"]);
  });
});

describe("computeRates", () => {
  it("computes every rate from raw counts with its denominator", () => {
    const r = computeRates(counts({ avgWatchS: 21, skipRate: 0.3, follows: 4 }), 42);
    expect(r.watchPct).toBeCloseTo(0.5);
    expect(r.skipRate).toBeCloseTo(0.3);
    expect(r.sendsPerReach).toBeCloseTo(0.01);
    expect(r.likesPerReach).toBeCloseTo(0.05);
    expect(r.followsPer1kViews).toBeCloseTo(4);
    expect(r.viewsPerViewer).toBeCloseTo(1.25);
  });
  it("gives null (n/a) when a numerator or denominator is missing or zero", () => {
    const r = computeRates(counts({ reach: 0, views: null }), null);
    expect(r).toEqual({
      watchPct: null,
      skipRate: null,
      sendsPerReach: null,
      likesPerReach: null,
      followsPer1kViews: null,
      viewsPerViewer: null,
    });
    expect(formatRate("watchPct", null)).toBe("n/a");
  });
  it("formats shares as percentages and the rest as numbers", () => {
    expect(formatRate("watchPct", 0.512)).toBe("51.2%");
    expect(formatRate("sendsPerReach", 0.0123)).toBe("1.23%");
    expect(formatRate("followsPer1kViews", 4.25)).toBe("4.3");
    expect(formatRate("viewsPerViewer", 1.256)).toBe("1.26");
    expect(ratesJson(computeRates(counts(), null))).toMatchObject({
      sends_per_reach: 0.01,
      likes_per_reach: 0.05,
      views_per_viewer: 1.25,
      watch_pct: null,
    });
  });
});

describe("medians", () => {
  const rates = (sends: number | null): Rates => ({
    watchPct: null,
    skipRate: null,
    sendsPerReach: sends,
    likesPerReach: null,
    followsPer1kViews: null,
    viewsPerViewer: null,
  });
  it("takes the middle of the known values", () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([null])).toBeNull();
  });
  it("groups rows, biggest group first, leaving out rows without a key", () => {
    const rows = [
      { k: "refutation", rates: rates(0.01) },
      { k: "refutation", rates: rates(0.03) },
      { k: "mystery", rates: rates(0.02) },
      { k: null, rates: rates(0.5) },
    ];
    const g = groupMedians(rows, (r) => r.k);
    expect(g.map((x) => [x.key, x.count, x.medians.sendsPerReach])).toEqual([
      ["refutation", 2, 0.02],
      ["mystery", 1, 0.02],
    ]);
    const stats = plannerInsightStats(
      rows.map((r) => ({
        technique: r.k,
        structure: null,
        style: "luminous-3d",
        routine: null,
        rates: r.rates,
      })),
    );
    expect(stats.by_style).toEqual([
      {
        key: "luminous-3d",
        count: 4,
        median_watch_pct: null,
        median_skip_rate: null,
        median_sends_per_reach: 0.025,
      },
    ]);
    expect(stats.by_structure).toEqual([]);
  });
});

describe("parseReading", () => {
  const post = "8d6f2c1e-1111-4222-8333-444455556666";
  it("accepts a reading and tidies its lines", () => {
    const r = parseReading({
      post_id: post,
      age: "7d",
      observed: ["  Sends per reach 1.2%, twice the account median. "],
      hypotheses: ["The comparison hook may travel well in DMs."],
    });
    expect(r).toEqual({
      ok: true,
      reading: {
        postId: post,
        age: "7d",
        observed: ["Sends per reach 1.2%, twice the account median."],
        hypotheses: ["The comparison hook may travel well in DMs."],
      },
    });
  });
  it("refuses bad shapes, too many or too long lines, and unknown ages", () => {
    expect(parseReading({ post_id: "x", age: "7d", observed: ["a"] }).ok).toBe(false);
    expect(parseReading({ post_id: post, age: "48h", observed: ["a"] }).ok).toBe(false);
    expect(parseReading({ post_id: post, age: "7d", observed: [] }).ok).toBe(false);
    expect(parseReading({ post_id: post, age: "7d", observed: Array(7).fill("a") }).ok).toBe(false);
    expect(parseReading({ post_id: post, age: "7d", observed: ["a".repeat(301)] }).ok).toBe(false);
    expect(parseReading({ post_id: post, age: "7d", observed: [1] }).ok).toBe(false);
  });
  it("refuses causal claims", () => {
    for (const line of [
      "The hook caused the spike.",
      "Sends drove reach.",
      "Views rose because of the music.",
      "The cat made it go viral.",
    ]) {
      const r = parseReading({ post_id: post, age: "24h", observed: ["ok"], hypotheses: [line] });
      expect(r.ok ? null : r.error).toBe("causal_claim");
    }
  });
  it("the fake session's readings pass the parser", () => {
    const rates = computeRates(counts(), 42);
    const fake = fakeReading({
      age: "24h",
      rates,
      accountMedians: computeRates(counts({ shares: 4 }), 42),
      technique: "refutation",
    });
    expect(fake.observed[0]).toContain("above the account's median");
    expect(parseReading({ post_id: post, age: "24h", ...fake }).ok).toBe(true);
  });
});
