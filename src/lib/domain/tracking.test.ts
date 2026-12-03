import { describe, expect, it } from "vitest";
import {
  addDays,
  dayRange,
  dayRows,
  freshness,
  parseRange,
  rangeDays,
  summarize,
  viewsPerVideo,
  type Counts,
  type DayTotal,
} from "./tracking";

const c = (views: number | null, likes: number | null = 0): Counts => ({
  views,
  likes,
  comments: 0,
  shares: 0,
  saves: 0,
});

const day = (d: string, views: number, posts = 0): DayTotal => ({
  day: d,
  views,
  likes: 0,
  comments: 0,
  shares: 0,
  saves: 0,
  posts,
});

describe("dates", () => {
  it("adds days across months", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(dayRange("2026-11-29", "2026-12-01")).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ]);
  });

  it("parses ranges and falls back to 28 days", () => {
    expect(parseRange("7d")).toBe("7d");
    expect(parseRange("nope")).toBe("28d");
    expect(rangeDays("7d", "2026-12-07")).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-07",
      prevFrom: "2026-11-24",
      prevTo: "2026-11-30",
    });
  });
});

describe("dayRows", () => {
  it("counts a new video in full on its first day", () => {
    const rows = dayRows({
      previous: null,
      publishedDay: "2026-12-01",
      today: "2026-12-01",
      current: c(500, 20),
    });
    expect(rows).toEqual([
      { day: "2026-12-01", counts: c(500, 20), gains: c(500, 20), measured: true },
    ]);
  });

  it("doesn't count an old video's views on the day tracking starts", () => {
    const [row] = dayRows({
      previous: null,
      publishedDay: "2026-10-01",
      today: "2026-12-01",
      current: c(9000),
    });
    expect(row?.gains.views).toBeNull();
    expect(row?.counts.views).toBe(9000);
  });

  it("gains what was added since the previous day, never negative", () => {
    const [up] = dayRows({
      previous: { day: "2026-11-30", counts: c(100) },
      publishedDay: null,
      today: "2026-12-01",
      current: c(160),
    });
    expect(up?.gains.views).toBe(60);
    const [down] = dayRows({
      previous: { day: "2026-11-30", counts: c(100) },
      publishedDay: null,
      today: "2026-12-01",
      current: c(90),
    });
    expect(down?.gains.views).toBe(0);
  });

  it("fills missed days evenly", () => {
    const rows = dayRows({
      previous: { day: "2026-11-28", counts: c(100) },
      publishedDay: null,
      today: "2026-12-01",
      current: c(400),
    });
    expect(rows.map((r) => [r.day, r.counts.views, r.gains.views, r.measured])).toEqual([
      ["2026-11-29", 200, 100, false],
      ["2026-11-30", 300, 100, false],
      ["2026-12-01", 400, 100, true],
    ]);
  });

  it("leaves a metric the platform doesn't report as null", () => {
    const [row] = dayRows({
      previous: { day: "2026-11-30", counts: c(100, null) },
      publishedDay: null,
      today: "2026-12-01",
      current: c(150, null),
    });
    expect(row?.gains.likes).toBeNull();
  });
});

describe("summarize", () => {
  it("emphasises today against the average full day", () => {
    const s = summarize({
      rows: [
        day("2026-12-01", 100),
        day("2026-12-02", 300),
        day("2026-12-03", 200),
        day("2026-12-04", 150),
      ],
      previousRows: [day("2026-11-28", 375)],
      from: "2026-12-01",
      to: "2026-12-04",
    });
    expect(s.total.views).toBe(750);
    expect(s.today).toBe(150);
    expect(s.yesterday).toBe(200);
    expect(s.averageDaily).toBe(200);
    expect(s.todayVsAverage).toBeCloseTo(-0.25);
    expect(s.best).toEqual({ day: "2026-12-02", views: 300 });
    expect(s.change).toBe(1);
    expect(s.series).toHaveLength(4);
  });

  it("sums several accounts' rows per day and fills empty days with 0", () => {
    const s = summarize({
      rows: [day("2026-12-01", 10), day("2026-12-01", 5), day("2026-12-03", 7)],
      previousRows: [],
      from: "2026-12-01",
      to: "2026-12-03",
    });
    expect(s.series.map((d) => d.views)).toEqual([15, 0, 7]);
    expect(s.change).toBeNull();
  });

  it("counts a streak of days above average", () => {
    const s = summarize({
      rows: [
        day("2026-12-01", 1),
        day("2026-12-02", 1),
        day("2026-12-03", 10),
        day("2026-12-04", 10),
        day("2026-12-05", 0),
      ],
      previousRows: [],
      from: "2026-12-01",
      to: "2026-12-05",
    });
    expect(s.streak).toBe(2);
  });

  it("counts posts per day across accounts, averaged over full days", () => {
    const s = summarize({
      rows: [
        day("2026-12-01", 0, 2),
        day("2026-12-01", 0, 1),
        day("2026-12-03", 0, 3),
        day("2026-12-04", 0, 4),
      ],
      previousRows: [],
      from: "2026-12-01",
      to: "2026-12-04",
    });
    expect(s.series.map((d) => d.posts)).toEqual([3, 0, 3, 4]);
    expect(s.total.posts).toBe(10);
    // Today (4) is still running: the average covers the three full days.
    expect(s.postsPerDay).toBe(2);
    expect(s.postingDays).toBe(3);
  });
});

describe("freshness", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  it("says how long ago", () => {
    expect(freshness(null, now)).toBe("Not updated yet");
    expect(freshness(new Date("2026-12-01T11:59:40Z"), now)).toBe("Updated just now");
    expect(freshness(new Date("2026-12-01T11:57:00Z"), now)).toBe("Updated 3 min ago");
    expect(freshness(new Date("2026-12-01T09:00:00Z"), now)).toBe("Updated 3 h ago");
  });
});

describe("viewsPerVideo", () => {
  it("averages known views and gives the median", () => {
    expect(viewsPerVideo([100, null, 300, 2000])).toEqual({ videos: 3, average: 800, median: 300 });
    expect(viewsPerVideo([10, 20, 30, 40])).toMatchObject({ median: 25 });
    expect(viewsPerVideo([null])).toEqual({ videos: 0, average: null, median: null });
  });
});
