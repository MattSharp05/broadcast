import type { Json } from "@/lib/db/types";
import { fakeReport } from "@/lib/domain/factory/fake-outputs";
import { stableUuid } from "@/lib/hash";
import { HOUR_MS, addProduction } from "./factory";
import { routinePage, routineSeed } from "./routines";
import { studioPage, studioSeed } from "./studio";
import type { SandboxSeed, Scenario } from "./types";

/**
 * Version reports (BC-60/61, playbook Ch 2, 6, 8, 9): the tides video's three versions carry
 * what their checks found. v1 fails a timing check and the visual review (a 0 for contrast), v2
 * has a warning, v3 passes clean; each has review stills, a contact sheet and the session's
 * revision counts. Its step runs, a voice rework and the revise session make the revision log.
 */

const json = (v: unknown) => v as NonNullable<Json>;

export function reportsSeed(name: string, now: Date): SandboxSeed {
  const seed = studioSeed(name, now, "batch-answered");
  const at = (h: number) => new Date(now.getTime() - h * HOUR_MS).toISOString();
  const pid = seed.factory.productions[0]?.id ?? "";
  for (const v of seed.factory.versions) {
    const r = fakeReport(v.number === 1 ? 0 : 1, { fail: v.number === 1 });
    if (v.number === 1) {
      r.visual_score = {
        scores: { ...r.visual_score.scores, contrast: 0, facts: 1 },
        total: 11,
        passed: false,
        notes: [
          "The label in scene 3 is grey on grey: contrast 2.1:1, under 4.5:1.",
          "The number at 0:18 has no claim id in the facts.",
        ],
      };
    }
    if (v.number === 2) {
      r.qa = r.qa.map((q) =>
        q.id === "sound.loudness"
          ? { ...q, status: "warn" as const, measured: "−12.4 LUFS", note: "Near the loud end." }
          : q,
      );
      r.revisions = { ...r.revisions, voice_takes: 2, renders: 1, fix_passes: 1, minutes: 31 };
    }
    v.qa = json(r.qa);
    v.visual_score = json(r.visual_score);
    v.stills = json(r.stills);
    v.contact_sheet_path = r.contact_sheet;
    v.revisions = json(r.revisions);
  }

  const run = (
    step: string,
    kind: "first" | "redo" | "revise",
    startH: number,
    minutes: number,
    reason: string | null = null,
    outcome: "done" | "failed" = "done",
  ) => {
    seed.factory.stepRuns.push({
      production_id: pid,
      step,
      kind,
      reason,
      outcome,
      started_at: at(startH),
      finished_at: new Date(now.getTime() - startH * HOUR_MS + minutes * 60_000).toISOString(),
    });
  };
  run("idea", "first", 30, 4);
  run("script", "first", 29.8, 9);
  run("style", "first", 29.5, 6);
  run("visuals", "first", 29, 14);
  run("render", "first", 24.6, 22, null, "failed");
  run(
    "render",
    "redo",
    24.2,
    11,
    "Redo: Remotion ran out of memory on scene 4; rendered in two parts.",
  );
  run("render", "redo", 18.5, 26, "Redo: voice: a warmer, slower read");
  run("revise", "revise", 12.6, 34, "3 notes on v2");

  seed.factory.reworks.push({
    production_id: pid,
    target: "voice",
    ref: null,
    note: "A warmer, slower read",
    status: "done",
    created_at: at(18.5),
  });
  return seed;
}

export const factoryQaChecks: Scenario = {
  name: "factory-qa-checks",
  page: `${studioPage("factory-qa-checks")}?tab=versions`,
  description:
    "Three versions with check results: v1 fails a timing check and the visual review (11 of 14), v2 has a warning, v3 passes.",
  build: ({ now }) => reportsSeed("factory-qa-checks", now),
};

export const factoryReports: Scenario = {
  name: "factory-reports",
  page: `${studioPage("factory-reports")}/reports`,
  description:
    "A video's reports page: checks per version, review stills and contact sheets, the revision log (runs, a redo, a rework, the revise session) and the cost.",
  build: ({ now }) => reportsSeed("factory-reports", now),
};

/**
 * A running routine whose latest past slot was skipped (playbook Ch 2): its video's render still
 * failed two measured checks after the fix passes and its own review failed, so it was neither
 * redone nor posted. The video stays in the Content Factory with its reports.
 */
export function skippedSeed(name: string, now: Date): SandboxSeed {
  const seed = routineSeed(name, now, { status: "running", approval: "auto", past: true });
  const id = (...parts: string[]) => stableUuid(name, ...parts);
  const slot =
    seed.factory.routineSlots.find((s) => s.status === "failed") ??
    seed.factory.routineSlots.find((s) => new Date(s.post_at) < now);
  if (!slot) return seed;
  const idea = "Why your code review takes so long";
  const pid = addProduction(seed, id, now, {
    key: "skipped",
    idea,
    style: "motion-graphics",
    account: "cj",
    done: ["idea", "script", "style", "visuals", "render"],
    status: "ready",
    hoursAgo: 3,
    autopilot: true,
  });
  const p = seed.factory.productions.find((x) => x.id === pid);
  if (p) {
    p.routine_id = slot.routine_id;
    p.run_mode = "one_session";
  }
  const report = fakeReport(1, { fail: true });
  report.qa = report.qa.map((q) =>
    q.id === "sync.captions"
      ? {
          ...q,
          status: "fail" as const,
          measured: "max drift 310 ms",
          note: "Captions trail the voice in scene 2.",
        }
      : q,
  );
  const review = {
    passed: false,
    notes: ["The last word is cut off by the end card.", "Captions lag in scene 2."],
  };
  const render = seed.factory.steps.find((s) => s.production_id === pid && s.step === "render");
  if (render) {
    render.output = json({
      ...(render.output as Record<string, unknown>),
      ...report,
      review,
    });
    render.attempt = 2;
  }
  const at = (h: number) => new Date(now.getTime() - h * HOUR_MS).toISOString();
  seed.factory.versions.push({
    id: id("version", "1"),
    production_id: pid,
    number: 1,
    media_id: id("media", "skipped"),
    proxy_path: "/factory/fake/version-1.mp4",
    duration_s: 60,
    fps: 30,
    width: 1080,
    height: 1920,
    bytes: 12_000_000,
    git_sha: "d41c7a0",
    made_by: "render",
    intent: "Rendered after two fix passes; timing.lastWord and sync.captions still fail.",
    loudness_lufs: -14,
    true_peak_db: -1.5,
    qa: json(report.qa),
    visual_score: json(report.visual_score),
    stills: json(report.stills),
    contact_sheet_path: report.contact_sheet,
    revisions: json({
      ...report.revisions,
      fix_passes: 2,
      renders: 3,
      minutes: 71,
      notes: [
        { stage: "render", reason: "qa timing.lastWord fail: last word 0.1 s before the end" },
        { stage: "render", reason: "qa sync.captions fail: max drift 310 ms" },
      ],
    }),
    self_review: json(review),
    created_at: at(2),
  });
  slot.status = "skipped";
  slot.production_id = pid;
  slot.message =
    "Skipped: measured checks still fail after the fix passes (timing.lastWord, sync.captions). Not redone, never posted.";
  return seed;
}

export const routineSkipped: Scenario = {
  name: "routine-skipped",
  page: routinePage("routine-skipped"),
  description:
    "A running routine with a skipped slot: its render still failed two checks and its own review, so it was neither redone nor posted.",
  build: ({ now }) => skippedSeed("routine-skipped", now),
};

export const REPORT_SCENARIOS: readonly Scenario[] = [
  factoryQaChecks,
  factoryReports,
  routineSkipped,
];
