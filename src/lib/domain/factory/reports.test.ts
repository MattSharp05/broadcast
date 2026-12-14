import { describe, expect, it } from "vitest";
import { fakeReport } from "./fake-outputs";
import {
  QA_MAX,
  STILLS_MAX,
  durationLabel,
  failingIds,
  groupQa,
  isRoutineRetry,
  parseQa,
  parseVersionReport,
  parseVisualScore,
  reportColumns,
  revisionLog,
  storedReport,
  summarizeQa,
  visualScoreDisagreement,
} from "./reports";

describe("visual_score passed vs its scores (BC-61)", () => {
  const scores = {
    frame0: 2,
    safe_area: 2,
    contrast: 2,
    tokens: 2,
    highlight: 2,
    script: 2,
    facts: 2,
  };

  it("keeps the recomputed verdict and the session's word, and flags a disagreement", () => {
    const lied = parseVisualScore({ scores: { ...scores, frame0: 0 }, passed: true });
    expect(lied).toMatchObject({ total: 12, passed: false, claimedPassed: true });
    expect(visualScoreDisagreement(lied)).toBe(
      "The visual score said passed, but its scores fail (12 of 14, frame0 at 0; needs 12+ and no 0): kept as failed.",
    );
    const short = parseVisualScore({
      scores: { ...scores, facts: undefined, tokens: 1 },
      passed: true,
    });
    expect(visualScoreDisagreement(short)).toMatch(/\(11 of 14, facts not scored;/);
    const modest = parseVisualScore({ scores, passed: false });
    expect(visualScoreDisagreement(modest)).toMatch(
      /said failed, but its scores pass \(14 of 14\)/,
    );
  });

  it("says nothing when they agree or the session sent no verdict", () => {
    expect(visualScoreDisagreement(parseVisualScore({ scores, passed: true }))).toBeNull();
    expect(visualScoreDisagreement(parseVisualScore({ scores }))).toBeNull();
    expect(visualScoreDisagreement(null)).toBeNull();
  });

  it("stores the session's word as claimed_passed, so a stored row still shows it", () => {
    const r = parseVersionReport({
      visual_score: { scores: { ...scores, frame0: 0 }, passed: true },
    });
    if (!r.ok) throw new Error(r.error);
    const cols = reportColumns(r.value);
    expect(cols.visual_score).toMatchObject({ passed: false, claimed_passed: true });
    expect(parseVisualScore(cols.visual_score)).toMatchObject({
      passed: false,
      claimedPassed: true,
    });
  });
});

const rec = (id: string, status: string, category = "timing") => ({
  id,
  category,
  status,
  measured: "1",
  threshold: "2",
});

describe("parseVersionReport", () => {
  it("reads a full report as the contract sends it", () => {
    const r = parseVersionReport(fakeReport(0));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.qa).toHaveLength(10);
    expect(r.value.visualScore).toMatchObject({ total: 12, max: 14, passed: true });
    expect(r.value.stills[0]).toEqual({
      url: "/factory/fake/still-1.svg",
      tS: 0,
      caption: "frame 0",
    });
    expect(r.value.contactSheet).toBe("/factory/fake/still-3.svg");
    expect(r.value.revisions).toMatchObject({ voiceTakes: 3, fixPasses: 1, minutes: 54 });
    expect(r.value.revisions?.notes[0]?.stage).toBe("render");
  });

  it("leaves every field out when none is sent", () => {
    expect(parseVersionReport({ git_sha: "abc" })).toEqual({
      ok: true,
      value: { qa: null, visualScore: null, stills: [], contactSheet: null, revisions: null },
    });
  });

  it("refuses a field of the wrong shape, naming it", () => {
    const bad = (body: Record<string, unknown>) => {
      const r = parseVersionReport(body);
      return r.ok ? null : r.error;
    };
    expect(bad({ qa: { id: "x" } })).toMatch(/^qa is a list/);
    expect(bad({ visual_score: [1, 2] })).toMatch(/^visual_score is an object/);
    expect(bad({ stills: "s1.jpg" })).toMatch(/^stills is a list/);
    expect(bad({ contact_sheet: "file:///tmp/sheet.jpg" })).toMatch(/^contact_sheet/);
    expect(bad({ revisions: 3 })).toMatch(/^revisions is an object/);
  });

  it("round-trips through the stored columns", () => {
    const r = parseVersionReport(fakeReport(1));
    if (!r.ok) throw new Error(r.error);
    const cols = reportColumns(r.value);
    expect(cols.stills[0]).toEqual({
      url: "/factory/fake/still-1.svg",
      t_s: 0,
      caption: "frame 0",
    });
    expect(storedReport({ ...cols, contact_sheet_path: cols.contact_sheet_path })).toEqual(r.value);
  });
});

describe("parseQa", () => {
  it("drops records without an id or a known status, and keeps unknown categories as other", () => {
    const qa = parseQa([
      rec("a", "pass"),
      rec("", "fail"),
      rec("b", "maybe"),
      "junk",
      rec("c", "fail", "Lighting"),
      { id: 7, category: "sound", status: "warn", measured: -14.2, threshold: null },
    ]);
    expect(qa.map((r) => [r.id, r.category, r.status])).toEqual([
      ["a", "timing", "pass"],
      ["c", "other", "fail"],
      ["7", "sound", "warn"],
    ]);
    expect(qa[2]).toMatchObject({ measured: "-14.2", threshold: "", note: null });
  });

  it("keeps at most 80 records and cuts notes at 300 characters", () => {
    const many = Array.from({ length: 100 }, (_, i) => ({
      ...rec(`r${i}`, "pass"),
      note: "x".repeat(400),
    }));
    const qa = parseQa(many);
    expect(qa).toHaveLength(QA_MAX);
    expect(qa[0]?.note).toHaveLength(300);
  });
});

describe("parseVisualScore", () => {
  const all = {
    frame0: 2,
    safe_area: 2,
    contrast: 2,
    tokens: 2,
    highlight: 2,
    script: 1,
    facts: 1,
  };

  it("recomputes the total and passes at 12 of 14 with no 0", () => {
    expect(parseVisualScore({ scores: all, total: 99, passed: false })).toMatchObject({
      total: 12,
      max: 14,
      passed: true,
    });
    expect(parseVisualScore({ scores: { ...all, facts: 0, script: 2 } })?.passed).toBe(false);
    expect(parseVisualScore({ scores: { ...all, script: 0, facts: 0 } })?.passed).toBe(false);
  });

  it("clamps scores to 0–2 and needs all seven to pass", () => {
    const v = parseVisualScore({
      scores: { frame0: 5, safe_area: -1, contrast: "2" },
      notes: ["ok", 3, ""],
    });
    expect(v).toMatchObject({
      scores: { frame0: 2, safe_area: 0 },
      total: 2,
      max: 4,
      passed: false,
    });
    expect(v?.notes).toEqual(["ok", "3"]);
    const six = { ...all } as Record<string, number>;
    delete six.facts;
    expect(parseVisualScore({ scores: { ...six, script: 2 } })?.passed).toBe(false);
  });
});

describe("stills", () => {
  it("keeps storage, https and public paths, at most 40", () => {
    const r = parseVersionReport({
      stills: [
        { url: "storage:factory/a.jpg", t_s: 1.23456 },
        { url: "javascript:alert(1)" },
        { url: "https://x.test/b.jpg", t_s: -1 },
        ...Array.from({ length: 50 }, () => ({ url: "/factory/fake/still-1.svg" })),
      ],
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.value.stills).toHaveLength(STILLS_MAX);
    expect(r.value.stills[0]).toEqual({ url: "storage:factory/a.jpg", tS: 1.235, caption: "" });
    expect(r.value.stills[1]).toEqual({ url: "https://x.test/b.jpg", tS: null, caption: "" });
  });
});

describe("QA summaries", () => {
  const qa = parseQa([
    rec("p1", "pass", "pacing"),
    rec("s1", "warn", "sound"),
    rec("t1", "pass", "timing"),
    rec("t2", "fail", "timing"),
    rec("v1", "pass", "visual"),
  ]);

  it("counts pass, warn and fail and lists the failing ids", () => {
    expect(summarizeQa(qa)).toEqual({ pass: 3, warn: 1, fail: 1 });
    expect(summarizeQa(null)).toEqual({ pass: 0, warn: 0, fail: 0 });
    expect(failingIds(qa)).toEqual(["t2"]);
  });

  it("groups by category, failing first, fails first inside a group", () => {
    const groups = groupQa(qa);
    expect(groups.map((g) => [g.category, g.worst])).toEqual([
      ["timing", "fail"],
      ["sound", "warn"],
      ["pacing", "pass"],
      ["visual", "pass"],
    ]);
    expect(groups[0]?.records.map((r) => r.id)).toEqual(["t2", "t1"]);
  });
});

describe("revisionLog", () => {
  const at = (m: number) => new Date(Date.UTC(2026, 11, 13, 10, m)).toISOString();

  it("lists runs, reworks, QA fails, the session's counts and a skipped slot, newest first", () => {
    const qa = parseQa([rec("timing.lastWord", "fail"), rec("sync.captions", "pass", "sync")]);
    const log = revisionLog({
      runs: [
        {
          step: "render",
          kind: "first",
          reason: null,
          outcome: "done",
          startedAt: at(0),
          finishedAt: at(12),
        },
        {
          step: "render",
          kind: "redo",
          reason: "Redo: Fix what your check found: the title is cut off",
          outcome: "failed",
          startedAt: at(20),
          finishedAt: at(21),
        },
        {
          step: "revise",
          kind: "revise",
          reason: "2 notes on v1",
          outcome: "running",
          startedAt: at(40),
          finishedAt: null,
        },
      ],
      reworks: [
        { target: "script_line", ref: "l2", note: "shorter", status: "done", createdAt: at(15) },
      ],
      versions: [
        {
          number: 1,
          madeBy: "render",
          createdAt: at(12),
          qa,
          revisions: {
            voiceTakes: 2,
            renders: 1,
            sessions: 1,
            fixPasses: 0,
            minutes: 12,
            notes: [],
          },
        },
      ],
      slot: { status: "skipped", message: "Skipped: timing.lastWord", updatedAt: at(50) },
    });
    expect(log.map((e) => [e.kind, e.title])).toEqual([
      ["slot", "Routine slot skipped"],
      ["revise", "Revise session (still running)"],
      ["retry", "Render: routine retry (failed after 1 min)"],
      ["rework", "Rework: script line l2"],
      ["qa", "v1: 1 check fails"],
      [
        "session",
        "v1, as the session counted it: 2 voice takes, 1 renders, 1 session, 0 fix passes, 12 min in all",
      ],
      ["run", "Render (took 12 min)"],
    ]);
    expect(log.find((e) => e.kind === "qa")?.detail).toBe("timing.lastWord");
    expect(log.filter((e) => e.bad).map((e) => e.kind)).toEqual(["slot", "retry", "qa"]);
  });

  it("tells routine retries from Matthew's redos", () => {
    expect(isRoutineRetry("Automatic retry after: Remotion crashed")).toBe(true);
    expect(isRoutineRetry("Redo: Fix before posting: caption too long")).toBe(true);
    expect(isRoutineRetry("warmer voice")).toBe(false);
    expect(isRoutineRetry(null)).toBe(false);
  });

  it("labels durations", () => {
    expect(durationLabel(42)).toBe("42 s");
    expect(durationLabel(600)).toBe("10 min");
    expect(durationLabel(3900)).toBe("1 h 5 min");
    expect(durationLabel(7200)).toBe("2 h");
  });
});
