import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { addDays } from "@/lib/domain/tracking";
import { followerDay } from "@/lib/domain/stats-schedule";
import { stableUuid } from "@/lib/hash";
import { fakeInsights } from "@/lib/providers/fake";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import { staleAccounts, syncAccounts } from "@/lib/scheduler/sync-videos";
import { adminClient } from "./helpers";

// Tracking (ADR 0010): the video sync against the local database, on the Sandbox (fake provider).

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-11-05T22:14:00Z");
const TODAY = followerDay(NOW, "Europe/London");
const CJ = stableUuid("tracking", "account", "cj");
const VIDEO = stableUuid("tracking", "video", "cj", "3");

async function load() {
  const scenario = getScenario("tracking");
  if (!scenario) throw new Error("tracking is not registered");
  await loadScenario(admin, scenario, { fixedNow: NOW });
}

async function accounts() {
  const { data, error } = await admin
    .from("social_accounts")
    .select("id, workspace_id, platform, platform_user_id")
    .eq("workspace_id", SANDBOX);
  if (error) throw error;
  return data;
}

const sync = async (only?: string) =>
  syncAccounts(
    admin,
    (await accounts()).filter((a) => !only || a.id === only),
    { deadline: Date.now() + 60_000, realNow: () => new Date(), tokenKey: null, instagram: null },
  );

async function daily(from = addDays(TODAY, -27)) {
  const { data, error } = await admin.rpc("tracking_daily", {
    p_workspace_id: SANDBOX,
    p_from: from,
    p_to: TODAY,
  });
  if (error) throw error;
  return data;
}

async function days(videoId: string) {
  const { data, error } = await admin
    .from("platform_video_days")
    .select("day, views, views_gain, measured")
    .eq("video_id", videoId)
    .order("day");
  if (error) throw error;
  return data;
}

describe("video sync", () => {
  beforeEach(load);
  afterAll(async () => {
    await admin.rpc("reset_sandbox");
  });

  it("agrees with the scenario's history: a sync changes no day's total", async () => {
    const before = await daily();
    const result = await sync();
    expect(result).toMatchObject({ synced: 3, failed: 0 });
    expect(result.videos).toBeGreaterThan(60);
    const after = await daily();
    const total = (rows: typeof before) => rows.reduce((s, r) => s + r.views, 0);
    expect(total(after)).toBe(total(before));
  });

  it("writes today's lifetime numbers from the platform", async () => {
    await sync(CJ);
    const { data } = await admin
      .from("platform_videos")
      .select("external_id, views, published_at")
      .eq("id", VIDEO)
      .single();
    const published = new Date(data?.published_at ?? "");
    const expected = fakeInsights(
      data?.external_id ?? "",
      1200,
      (NOW.getTime() - published.getTime()) / 3_600_000,
    );
    expect(data?.views).toBe(expected.views);
    expect((await days(VIDEO)).at(-1)).toMatchObject({
      day: TODAY,
      views: expected.views,
      measured: true,
    });
  });

  it("fills the days the scheduler missed evenly", async () => {
    const { error } = await admin
      .from("platform_video_days")
      .delete()
      .eq("video_id", VIDEO)
      .gte("day", addDays(TODAY, -3));
    if (error) throw error;
    await sync(CJ);
    const last = (await days(VIDEO)).slice(-4);
    expect(last.map((d) => d.day)).toEqual([-3, -2, -1, 0].map((n) => addDays(TODAY, n)));
    expect(last.map((d) => d.measured)).toEqual([false, false, false, true]);
  });

  it("doesn't count an old video's earlier views on its first day", async () => {
    const { error } = await admin.from("platform_video_days").delete().eq("video_id", VIDEO);
    if (error) throw error;
    await sync(CJ);
    const rows = await days(VIDEO);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.views_gain).toBeNull();
  });

  it("counts the videos published per local day", async () => {
    const from = addDays(TODAY, -27);
    const { data, error } = await admin.rpc("tracking_posts", {
      p_workspace_id: SANDBOX,
      p_from: from,
      p_to: TODAY,
      p_tz: "Europe/London",
    });
    if (error) throw error;
    const { data: videos } = await admin
      .from("platform_videos")
      .select("account_id, published_at")
      .eq("workspace_id", SANDBOX);
    const expected = new Map<string, number>();
    for (const v of videos ?? []) {
      if (!v.published_at) continue;
      const day = followerDay(new Date(v.published_at), "Europe/London");
      if (day < from || day > TODAY) continue;
      const key = `${v.account_id}|${day}`;
      expected.set(key, (expected.get(key) ?? 0) + 1);
    }
    expect(expected.size).toBeGreaterThan(10);
    const got = new Map<string, number>();
    for (const r of data) {
      const key = `${r.account_id}|${r.day}`;
      got.set(key, (got.get(key) ?? 0) + r.posts);
    }
    expect(got).toEqual(expected);
  });

  it("splits the days and posts by the routine that made each video", async () => {
    const routine = stableUuid("tracking", "routine", "explainers");
    const { data: links, error } = await admin.rpc("tracking_video_routines", {
      p_workspace_id: SANDBOX,
    });
    if (error) throw error;
    // Every 4th @codingjourney video of the last 30 days, through its Factory video.
    expect(links.length).toBeGreaterThan(3);
    expect(links.every((l) => l.routine_id === routine)).toBe(true);
    const mine = new Set(links.map((l) => l.video_id));

    const rows = await daily();
    const fromRoutine = rows.filter((r) => r.routine_id === routine);
    expect(fromRoutine.length).toBeGreaterThan(0);
    expect(fromRoutine.every((r) => r.account_id === CJ)).toBe(true);
    // The routine's rows hold exactly its videos' gains.
    const { data: gains } = await admin
      .from("platform_video_days")
      .select("video_id, views_gain")
      .eq("workspace_id", SANDBOX)
      .gte("day", addDays(TODAY, -27))
      .in("video_id", [...mine]);
    const expected = (gains ?? []).reduce((n, g) => n + (g.views_gain ?? 0), 0);
    expect(fromRoutine.reduce((n, r) => n + r.views, 0)).toBe(expected);

    const { data: posts } = await admin.rpc("tracking_posts", {
      p_workspace_id: SANDBOX,
      p_from: addDays(TODAY, -27),
      p_to: TODAY,
      p_tz: "Europe/London",
    });
    const routinePosts = (posts ?? [])
      .filter((r) => r.routine_id === routine)
      .reduce((n, r) => n + r.posts, 0);
    expect(routinePosts).toBeGreaterThan(0);
    expect(routinePosts).toBeLessThanOrEqual(links.length);
  });

  it("adds up each posted Factory video's tokens", async () => {
    const { data, error } = await admin.rpc("tracking_video_tokens", { p_workspace_id: SANDBOX });
    if (error) throw error;
    expect(data.length).toBeGreaterThan(3);
    const { data: usage } = await admin
      .from("factory_usage")
      .select("output_tokens")
      .eq("workspace_id", SANDBOX);
    const total = (usage ?? []).reduce((n, u) => n + u.output_tokens, 0);
    expect(data.reduce((n, r) => n + r.output_tokens, 0)).toBe(total);
    expect(data.every((r) => r.sessions === 5)).toBe(true);
    // Each is on a tracked video through its post.
    const { data: videos } = await admin
      .from("platform_videos")
      .select("post_id")
      .in(
        "post_id",
        data.map((r) => r.post_id),
      );
    expect(videos).toHaveLength(data.length);
  });

  it("leaves accounts synced in the last hour alone", async () => {
    const stale = await staleAccounts(admin, {
      staleMs: 60 * 60_000,
      realNow: new Date(),
      workspaceIds: [SANDBOX],
      limit: 10,
      deps: { instagram: null, tokenKey: null },
    });
    expect(stale).toEqual([]);
    const forced = await staleAccounts(admin, {
      staleMs: 0,
      realNow: new Date(Date.now() + 1000),
      workspaceIds: [SANDBOX],
      limit: 10,
      deps: { instagram: null, tokenKey: null },
    });
    expect(forced).toHaveLength(3);
  });
});
