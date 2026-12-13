import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as dueGet } from "@/app/api/insights/due/route";
import { POST as readingPost } from "@/app/api/insights/readings/route";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { mintInsightsToken, mintRoutineToken } from "@/lib/factory/tokens";
import { loadInsightRows } from "@/lib/insights/data";
import { plannerInsights, runReadings } from "@/lib/insights/readings";
import { getScenario } from "@/lib/scenarios";
import { INSIGHTS_FRESH, insightsPostId } from "@/lib/scenarios/insights";
import { loadScenario } from "@/lib/scenarios/load";
import { syncAccounts } from "@/lib/scheduler/sync-videos";
import { stableUuid } from "@/lib/hash";
import { adminClient } from "./helpers";

// Insights (ADR 0012) against the local stack, on the Sandbox: snapshots captured by the video sync,
// the readings API with its insights-scoped token, the fake readings runner and the planner's insights.

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-11-05T22:14:00Z");
const ctx = { db: admin, workspaceId: SANDBOX };

async function load(name: string) {
  const s = getScenario(name);
  if (!s) throw new Error(`${name} is not registered`);
  await loadScenario(admin, s, { fixedNow: NOW });
}

async function snapshots(postId: string) {
  const { data, error } = await admin
    .from("post_snapshots")
    .select("age, views, video_id")
    .eq("workspace_id", SANDBOX)
    .eq("post_id", postId);
  if (error) throw error;
  return data;
}

function request(token: string | null, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest("http://localhost/api/insights", {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const sync = async () => {
  const { data, error } = await admin
    .from("social_accounts")
    .select("id, workspace_id, platform, platform_user_id")
    .eq("workspace_id", SANDBOX);
  if (error) throw error;
  return syncAccounts(admin, data, {
    deadline: Date.now() + 60_000,
    realNow: () => new Date(),
    tokenKey: null,
    instagram: null,
  });
};

afterAll(async () => {
  await admin.rpc("reset_sandbox");
});

describe("snapshots", () => {
  beforeEach(() => load("insights-due"));

  it("the video sync freezes a post once it passes 24 h, once, and leaves earlier ones alone", async () => {
    const fresh = insightsPostId("insights-due", INSIGHTS_FRESH);
    expect(await snapshots(fresh)).toEqual([]);
    const before = await admin
      .from("post_snapshots")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", SANDBOX);
    await sync();
    const after = await snapshots(fresh);
    expect(after).toHaveLength(1);
    expect(after[0]?.age).toBe("24h");
    expect(after[0]?.views).toBeGreaterThan(0);
    expect(after[0]?.video_id).not.toBeNull();
    await sync();
    expect(await snapshots(fresh)).toHaveLength(1);
    const total = await admin
      .from("post_snapshots")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", SANDBOX);
    expect(total.count).toBe((before.count ?? 0) + 1);
  });

  it("loads rows with their recipe, structure and rates", async () => {
    const rows = await loadInsightRows(admin, SANDBOX, { age: "7d" });
    expect(rows.length).toBeGreaterThan(1);
    const brain = rows.find((r) => r.postId === insightsPostId("insights-due", "brain"));
    expect(brain).toMatchObject({
      technique: "refutation",
      structure: "misconception-correction-demo",
      style: "handmade-2d",
      lengthS: 40,
      reading: null,
    });
    expect(brain?.rates.sendsPerReach).toBeCloseTo(0.018, 2);
  });
});

describe("readings API", () => {
  beforeEach(() => load("insights-due"));

  it("refuses a missing or another scope's token", async () => {
    expect((await dueGet(request(null))).status).toBe(401);
    const routine = stableUuid("insights-due", "routine", "explainers");
    const planner = await mintRoutineToken(ctx, routine);
    expect((await dueGet(request(planner))).status).toBe(401);
  });

  it("lists due snapshots and saves a reading, refusing causal claims and unknown snapshots", async () => {
    const token = await mintInsightsToken(ctx);
    const res = await dueGet(request(token));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      due: {
        post_id: string;
        age: string;
        video: { structure: string | null; hook_technique: string | null };
        rates: Record<string, number | null>;
        account_medians: Record<string, number | null>;
      }[];
    };
    expect(body.due.length).toBeGreaterThan(5);
    const first = body.due[0];
    if (!first) throw new Error("nothing due");
    expect(first.video.structure).toBeTruthy();
    expect(first.rates).toHaveProperty("sends_per_reach");
    expect(first.account_medians).toHaveProperty("videos");

    const causal = await readingPost(
      request(token, {
        post_id: first.post_id,
        age: first.age,
        observed: ["The hook caused the spike."],
      }),
    );
    expect(causal.status).toBe(422);
    expect(((await causal.json()) as { error: string }).error).toBe("causal_claim");

    // "brain" is 10 days old: it has no 28-day snapshot.
    const unknown = await readingPost(
      request(token, {
        post_id: insightsPostId("insights-due", "brain"),
        age: "28d",
        observed: ["Seen."],
      }),
    );
    expect(unknown.status).toBe(404);

    const ok = await readingPost(
      request(token, {
        post_id: first.post_id,
        age: first.age,
        observed: ["Sends per reach sit above the account median."],
        hypotheses: ["The question hook may travel in DMs."],
      }),
    );
    expect(ok.status).toBe(200);
    const again = (await (await dueGet(request(token))).json()) as typeof body;
    expect(again.due).toHaveLength(body.due.length - 1);
  });
});

describe("readings runner", () => {
  beforeEach(() => load("insights-due"));

  it("writes canned readings in the Sandbox, then waits a day", async () => {
    const run = await runReadings(admin, SANDBOX);
    expect(run.kind).toBe("fake");
    const rows = await loadInsightRows(admin, SANDBOX);
    expect(rows.every((r) => r.reading)).toBe(true);
    expect((await runReadings(admin, SANDBOX)).kind).toBe("skipped");
    expect((await runReadings(admin, SANDBOX, { force: true })).kind).toBe("none");
  });

  it("gives the planner the latest readings and the stats at 7 d", async () => {
    await load("insights");
    const insights = await plannerInsights(admin, SANDBOX);
    expect(insights.readings.length).toBeGreaterThan(0);
    expect(insights.readings.length).toBeLessThanOrEqual(20);
    expect(insights.stats.by_structure.length).toBeGreaterThan(0);
    expect(insights.stats.by_technique[0]).toHaveProperty("median_sends_per_reach");
  });
});
