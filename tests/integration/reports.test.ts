import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { POST as assetsPost } from "@/app/api/factory/[id]/assets/route";
import { POST as checkpointPost } from "@/app/api/factory/[id]/checkpoint/route";
import type { Json } from "@/lib/db/types";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { mintFactoryToken } from "@/lib/factory/engine";
import { stableUuid } from "@/lib/hash";
import { advanceRoutine } from "@/lib/routines/builder";
import { approvePlan } from "@/lib/routines/planner";
import { getSlots } from "@/lib/routines/store";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import { adminClient } from "./helpers";

// BC-54…56 against the local stack: version reports stored per version, the routine skip rule,
// timed step runs, and the costs per posted video Tracking reads.

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-11-05T22:14:00Z");
const ctx = { db: admin, workspaceId: SANDBOX, now: NOW, timezone: "Europe/London" };

async function load(name: string) {
  const s = getScenario(name);
  if (!s) throw new Error(name);
  await loadScenario(admin, s, { fixedNow: NOW });
}

function call<P>(
  handler: (r: NextRequest, c: { params: Promise<P> }) => Promise<Response>,
  params: P,
  token: string,
  body: unknown,
) {
  return handler(
    new NextRequest("http://localhost/api/x", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve(params) },
  );
}

const QA = [
  {
    id: "timing.lastWord",
    category: "timing",
    status: "fail",
    measured: "0.1 s",
    threshold: "≥ 0.5 s",
  },
  { id: "sync.captions", category: "sync", status: "pass", measured: "40 ms", threshold: "120" },
];

afterAll(async () => {
  await admin.rpc("reset_sandbox");
});

describe("render checkpoint with a version report", () => {
  const render = stableUuid("factory-pipeline", "production", "render");

  it("refuses a malformed report before storing anything, and keeps a good one on the version", async () => {
    await load("factory-pipeline");
    const token = await mintFactoryToken(ctx, render);
    const bad = await call(checkpointPost, { id: render }, token, {
      step: "render",
      output: { upload: "storage:x", git_sha: "abc1234", qa: { id: "x" } },
    });
    expect(bad.status).toBe(422);
    expect(await bad.json()).toMatchObject({ error: "bad_report" });

    const asked = await call(assetsPost, { id: render }, token, {
      name: "final.mp4",
      content_type: "video/mp4",
    });
    const { path, upload_url } = (await asked.json()) as { path: string; upload_url: string };
    await fetch(upload_url, {
      method: "PUT",
      headers: { "content-type": "video/mp4" },
      body: readFileSync(join(process.cwd(), "tests/fixtures/video", "reel-9x16.mp4")),
    });
    const res = await call(checkpointPost, { id: render }, token, {
      step: "render",
      output: {
        upload: path,
        git_sha: "abc1234",
        duration_s: 12,
        face_share: null,
        imagery_credits: [],
        qa: [...QA, { id: "", status: "fail" }],
        visual_score: {
          scores: {
            frame0: 2,
            safe_area: 2,
            contrast: 0,
            tokens: 2,
            highlight: 2,
            script: 2,
            facts: 2,
          },
          total: 12,
          passed: true,
          notes: ["Low contrast in scene 3."],
        },
        stills: [{ url: "storage:factory/x/s01.jpg", t_s: 0, caption: "frame 0" }],
        contact_sheet: "storage:factory/x/sheet.jpg",
        revisions: { voice_takes: 2, renders: 2, sessions: 1, fix_passes: 1, minutes: 40 },
      },
    });
    expect(res.status).toBe(200);
    const v = await admin
      .from("production_versions")
      .select("qa, visual_score, stills, contact_sheet_path, revisions")
      .eq("production_id", render)
      .order("number", { ascending: false })
      .limit(1)
      .single();
    expect(v.data?.qa).toHaveLength(2);
    // The rubric is recomputed: a 0 never passes, whatever the session said.
    expect(v.data?.visual_score).toMatchObject({ total: 12, passed: false, claimed_passed: true });
    // BC-61: the disagreement is said in the activity.
    const flagged = await admin
      .from("production_events")
      .select("actor, step, intent")
      .eq("production_id", render)
      .like("intent", "The visual score said passed%");
    expect(flagged.data).toEqual([
      {
        actor: "system",
        step: "render",
        intent:
          "The visual score said passed, but its scores fail (12 of 14, contrast at 0; needs 12+ and no 0): kept as failed.",
      },
    ]);
    expect(v.data?.stills).toEqual([
      { url: "storage:factory/x/s01.jpg", t_s: 0, caption: "frame 0" },
    ]);
    expect(v.data?.contact_sheet_path).toBe("storage:factory/x/sheet.jpg");
    expect(v.data?.revisions).toMatchObject({ fix_passes: 1, minutes: 40 });

    // The render's run is finished (it was running when the scenario loaded, without a run row,
    // so only the closing of open runs is checked: none stays open).
    const open = await admin
      .from("production_step_runs")
      .select("id")
      .eq("production_id", render)
      .eq("outcome", "running");
    expect(open.data).toEqual([]);
  });

  it("refuses to change a version's report after insert", async () => {
    await load("factory-qa-checks");
    const v = await admin
      .from("production_versions")
      .select("id")
      .eq("workspace_id", SANDBOX)
      .eq("number", 1)
      .single();
    const { error } = await admin
      .from("production_versions")
      .update({ qa: [] as Json })
      .eq("id", v.data?.id ?? "");
    expect(error?.code).toBe("23514");
  });
});

describe("routine skip rule", () => {
  const routineId = stableUuid("routine-skipped", "routine", "weekend");

  async function rebuild(qa: unknown[]) {
    await load("routine-skipped");
    const slots = await getSlots(admin, SANDBOX, routineId);
    const slot = slots.find((s) => s.status === "skipped");
    if (!slot?.productionId) throw new Error("no skipped slot");
    // Back to building, as if the render had just come in.
    await admin
      .from("routine_slots")
      .update({ status: "building", message: null })
      .eq("id", slot.id);
    const step = await admin
      .from("production_steps")
      .select("output, attempt")
      .eq("production_id", slot.productionId)
      .eq("step", "render")
      .single();
    await admin
      .from("production_steps")
      .update({ output: { ...(step.data?.output as Record<string, Json>), qa: qa as Json } })
      .eq("production_id", slot.productionId)
      .eq("step", "render");
    return { slot, attempt: step.data?.attempt ?? 0 };
  }

  it("skips a video whose checks still fail and whose review failed: no redo, never posted", async () => {
    const { slot, attempt } = await rebuild(QA);
    const counts = await advanceRoutine(ctx, routineId);
    expect(counts.skipped).toBe(1);
    const after = (await getSlots(admin, SANDBOX, routineId)).find((s) => s.id === slot.id);
    expect(after?.status).toBe("skipped");
    expect(after?.message).toContain("timing.lastWord");
    expect(after?.retries).toBe(0);
    expect(after?.postId).toBeNull();
    const step = await admin
      .from("production_steps")
      .select("attempt, status")
      .eq("production_id", slot.productionId ?? "")
      .eq("step", "render")
      .single();
    expect(step.data).toMatchObject({ attempt, status: "approved" });
  });

  it("keeps the single redo when the review fails but every check passes", async () => {
    const { slot } = await rebuild(QA.map((q) => ({ ...q, status: "pass" })));
    const counts = await advanceRoutine(ctx, routineId);
    expect(counts.retried).toBe(1);
    const after = (await getSlots(admin, SANDBOX, routineId)).find((s) => s.id === slot.id);
    expect(after?.retries).toBe(1);
    expect(after?.status).not.toBe("skipped");
  });
});

describe("fake runner and step runs", () => {
  it("stores the fake report on each routine video's version and times every step", async () => {
    await load("routine-planned");
    const id = stableUuid("routine-planned", "routine", "weekend");
    await approvePlan(ctx, id);
    await advanceRoutine(ctx, id);
    const slot = (await getSlots(admin, SANDBOX, id)).find((s) => s.productionId);
    const pid = slot?.productionId ?? "";
    const v = await admin
      .from("production_versions")
      .select("qa, visual_score, stills, revisions")
      .eq("production_id", pid)
      .single();
    expect(Array.isArray(v.data?.qa) && v.data.qa.length).toBeGreaterThan(5);
    expect(v.data?.visual_score).toMatchObject({ passed: true });
    expect((v.data?.stills as unknown[]).length).toBeGreaterThan(0);
    const runs = await admin
      .from("production_step_runs")
      .select("step, kind, outcome")
      .eq("production_id", pid);
    expect(new Set(runs.data?.map((r) => r.step))).toEqual(
      new Set(["idea", "script", "style", "visuals", "render"]),
    );
    expect(runs.data?.every((r) => r.kind === "first" && r.outcome === "done")).toBe(true);
  });
});

describe("tracking_video_costs", () => {
  it("gives each posted Factory video its spend, renders and time on fixes", async () => {
    await load("tracking");
    const { data, error } = await admin.rpc("tracking_video_costs", { p_workspace_id: SANDBOX });
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(3);
    const heavy = data?.find((c) => c.production_id === stableUuid("tracking", "production", "0"));
    // Two render redos of 24 min over 4+10+6+15+25 min of first runs.
    expect(heavy).toMatchObject({ render_attempts: 3, spend_usd: 0.281 });
    expect(Number(heavy?.fix_seconds)).toBe(48 * 60);
    expect(Number(heavy?.total_seconds)).toBe((48 + 60) * 60);
  });
});
