import { describe, expect, it } from "vitest";
import {
  costSummary,
  costsByRoutine,
  revisionShare,
  revisionWarnings,
  shareLabel,
  type CostedVideo,
} from "./costs";

const video = (
  id: string,
  over: Partial<CostedVideo> & {
    fix?: number;
    total?: number;
    spend?: number;
    renders?: number;
  } = {},
): CostedVideo => ({
  id,
  accountId: over.accountId ?? "a1",
  routineId: over.routineId ?? null,
  publishedAt: over.publishedAt ?? "2026-12-01T10:00:00Z",
  tokens:
    over.tokens === undefined
      ? { input: 100, output: 50, cacheRead: 800, cacheWrite: 50 }
      : over.tokens,
  cost:
    over.cost === undefined
      ? {
          spendUsd: over.spend ?? 0.5,
          renderAttempts: over.renders ?? 2,
          fixSeconds: over.fix ?? 600,
          totalSeconds: over.total ?? 3000,
        }
      : over.cost,
});

describe("revisionShare", () => {
  it("is fix time over all time, null without timings", () => {
    expect(revisionShare({ fixSeconds: 600, totalSeconds: 3000 })).toBe(0.2);
    expect(revisionShare({ fixSeconds: 0, totalSeconds: 0 })).toBeNull();
    expect(revisionShare(null)).toBeNull();
    expect(revisionShare({ fixSeconds: 9, totalSeconds: 3 })).toBe(1);
    expect(shareLabel(0.384)).toBe("38%");
    expect(shareLabel(null)).toBe("—");
  });
});

describe("costSummary", () => {
  it("sums tokens, spend, fix time and renders over the published Factory videos", () => {
    const s = costSummary([
      video("v1", { spend: 1, renders: 1, fix: 0, total: 1000 }),
      video("v2", { spend: 0.5, renders: 3, fix: 1000, total: 1000, tokens: null }),
      video("v3", { cost: null }),
    ]);
    expect(s).toMatchObject({
      videos: 2,
      withTokens: 1,
      tokensPerVideo: 1000,
      spendUsd: 1.5,
      spendPerVideo: 0.75,
      revisionShare: 0.5,
      renderAttempts: 4,
      rendersPerVideo: 2,
    });
  });

  it("is empty without costed videos", () => {
    expect(costSummary([])).toMatchObject({
      videos: 0,
      tokensPerVideo: null,
      spendPerVideo: null,
      revisionShare: null,
      rendersPerVideo: null,
    });
  });
});

describe("revisionWarnings", () => {
  const day = (d: number) => `2026-12-${String(d).padStart(2, "0")}T10:00:00Z`;

  it("warns when the newest three videos of a routine are above 30%", () => {
    const list = [
      video("v1", { routineId: "r1", publishedAt: day(1), fix: 100, total: 1000 }),
      video("v2", { routineId: "r1", publishedAt: day(2), fix: 400, total: 1000 }),
      video("v3", { routineId: "r1", publishedAt: day(3), fix: 500, total: 1000 }),
      video("v4", { routineId: "r1", publishedAt: day(4), fix: 310, total: 1000 }),
    ];
    const w = revisionWarnings(list);
    expect(w).toContainEqual({ by: "routine", id: "r1", streak: 3, shares: [0.31, 0.5, 0.4] });
    // The same four videos are on one account.
    expect(w).toContainEqual({ by: "account", id: "a1", streak: 3, shares: [0.31, 0.5, 0.4] });
  });

  it("doesn't warn when a video in the newest three is at or under 30%, or without timings", () => {
    const list = [
      video("v1", { routineId: "r1", publishedAt: day(1), fix: 500, total: 1000 }),
      video("v2", { routineId: "r1", publishedAt: day(2), fix: 500, total: 1000 }),
      video("v3", { routineId: "r1", publishedAt: day(3), fix: 300, total: 1000 }),
      video("v4", { routineId: "r1", publishedAt: day(4), fix: 500, total: 1000 }),
      video("v5", { routineId: "r1", publishedAt: day(5), cost: null }),
    ];
    expect(revisionWarnings(list)).toEqual([]);
  });

  it("keeps routines and accounts apart", () => {
    const list = [
      video("v1", { accountId: "a1", publishedAt: day(1), fix: 500, total: 1000 }),
      video("v2", { accountId: "a2", publishedAt: day(2), fix: 500, total: 1000 }),
      video("v3", { accountId: "a1", publishedAt: day(3), fix: 500, total: 1000 }),
    ];
    expect(revisionWarnings(list)).toEqual([]);
  });
});

describe("costsByRoutine", () => {
  it("summarises each routine and the videos outside one", () => {
    const rows = costsByRoutine([
      video("v1", { routineId: "r1" }),
      video("v2", { routineId: "r1" }),
      video("v3"),
      video("v4", { routineId: "r2", cost: null }),
    ]);
    expect(rows.map((r) => [r.routineId, r.videos])).toEqual([
      ["r1", 2],
      [null, 1],
    ]);
  });
});
