import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/routines/route";
import { createApiKey } from "@/lib/db/api-keys";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { buildBrief } from "@/lib/factory/brief";
import { advanceRoutine } from "@/lib/routines/builder";
import { approvePlan } from "@/lib/routines/planner";
import { getSlots } from "@/lib/routines/store";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import { stableUuid } from "@/lib/hash";
import { adminClient } from "./helpers";

// ADR 0014: routines set up by a Claude session with the content API key, and a routine with a
// rule per post of the day, against the local stack.

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-11-05T12:14:00Z");
const ctx = { db: admin, workspaceId: SANDBOX, now: NOW, timezone: "Europe/London" };
let key: string;

async function load(name: string) {
  const s = getScenario(name);
  if (!s) throw new Error(name);
  await loadScenario(admin, s, { fixedNow: NOW });
  key = (await createApiKey(admin, { kind: "sandbox", name: "routines test" })).key;
}

const post = (body: unknown, auth: string | null = key) =>
  POST(
    new NextRequest("http://localhost/api/routines", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );

const count = async (table: "routines" | "productions" | "posts") =>
  (await admin.from(table).select("*", { count: "exact", head: true }).eq("workspace_id", SANDBOX))
    .count;

const FIVE = { accounts: ["codingjourney"], posts_per_day: 5, days: 5 };
interface Made {
  id: string;
  url: string;
  posts: number;
  schedule: { local: string; what: string; account: string; short_notice: boolean }[];
}

describe("POST /api/routines", () => {
  beforeEach(async () => {
    await load("routine-template");
  });

  it("needs a key", async () => {
    expect((await post(FIVE, null)).status).toBe(401);
    expect((await post(FIVE, "bc_sandbox_nope")).status).toBe(401);
  });

  it("a dry run answers with the schedule and saves nothing", async () => {
    const before = await count("routines");
    const res = await post({ ...FIVE, posts: [{ look: "3d" }, { look: "2d" }], dry_run: true });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Made;
    expect(body.posts).toBe(25);
    expect(body.schedule[0]).toMatchObject({ account: "@codingjourney", short_notice: true });
    expect(body.schedule.at(-1)).toMatchObject({ short_notice: false });
    expect(await count("routines")).toBe(before);
  });

  it("music only: every video has music and no voice, and the brief says so (ADR 0015)", async () => {
    const res = await post({
      ...FIVE,
      days: 1,
      voices: ["none"],
      posts: [{}, { format: "carousel" }],
    });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as Made;
    const planned = await getSlots(admin, SANDBOX, id);
    const videos = planned.filter((s) => s.postOfDay % 2 === 0);
    expect(videos.length).toBeGreaterThan(0);
    expect(new Set(videos.map((s) => s.brief?.voiceKey))).toEqual(new Set(["none"]));
    expect(videos.every((s) => s.brief?.musicKey)).toBe(true);

    await approvePlan(ctx, id);
    await advanceRoutine(ctx, id);
    const made = await admin
      .from("productions")
      .select("id, format, voice_key, music_key, status")
      .eq("routine_id", id)
      .eq("format", "video");
    expect(made.data?.length).toBeGreaterThan(0);
    for (const v of made.data ?? []) {
      expect(v.voice_key).toBe("none");
      expect(v.music_key).toBeTruthy();
      expect(v.status).not.toBe("failed");
    }
    const brief = await buildBrief(ctx, made.data?.[0]?.id ?? "");
    expect(brief.video).toMatchObject({ voiceover: false, voice: null });
    expect(brief.video.music).toBeTruthy();
  });

  it("any voice never means no voice", async () => {
    const res = await post({ ...FIVE, days: 1 });
    const { id } = (await res.json()) as Made;
    const slots = await getSlots(admin, SANDBOX, id);
    expect(slots.some((s) => s.brief?.voiceKey === "none")).toBe(false);
  });

  it("makes the routine and plans it; nothing is made or posted before approval", async () => {
    const res = await post({
      ...FIVE,
      posts: [{ look: "3d" }, { look: "2d" }, { look: "3d" }, {}, { format: "carousel" }],
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Made;
    expect(body.url).toMatch(new RegExp(`/routines/${body.id}$`));
    const r = await admin.from("routines").select("*").eq("id", body.id).single();
    expect(r.data).toMatchObject({
      workspace_id: SANDBOX,
      name: "5 a day on @codingjourney",
      status: "planned",
      approval: "auto",
      lead_minutes: 180,
      approved_at: null,
    });
    const slots = await getSlots(admin, SANDBOX, body.id);
    expect(slots).toHaveLength(25);
    await advanceRoutine(ctx, body.id);
    expect(await count("productions")).toBe(0);
    expect(await count("posts")).toBe(0);
  });

  it("refuses an account that isn't in the key's workspace, and bad fields", async () => {
    const other = await post({ ...FIVE, accounts: ["nobody.here"] });
    expect(other.status).toBe(422);
    expect(await other.json()).toMatchObject({ error: "unknown_account" });
    expect((await post({ ...FIVE, use_avatar: true })).status).toBe(422);
    expect((await post({ ...FIVE, posts: [{ styles: ["nope"] }] })).status).toBe(422);
  });
});

it("GET /api/routines lists what a routine can be made from", async () => {
  await load("routine-planned");
  const get = (auth?: string) =>
    GET(
      new NextRequest("http://localhost/api/routines", {
        headers: auth ? { authorization: `Bearer ${auth}` } : {},
      }),
    );
  expect((await get()).status).toBe(401);
  const res = await get(key);
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    accounts: { handle: string }[];
    styles: { key: string; look: string }[];
    routines: { status: string }[];
  };
  // The key also works in its own header, and a wrong Authorization isn't rescued by it.
  const own = (headers: Record<string, string>) =>
    GET(new NextRequest("http://localhost/api/routines", { headers }));
  expect((await own({ "x-api-key": key })).status).toBe(200);
  expect((await own({ "x-api-key": "bc_sandbox_nope" })).status).toBe(401);
  expect((await own({ "x-api-key": key, authorization: "Bearer bcf_live_x" })).status).toBe(401);
  expect(body.accounts.map((a) => a.handle)).toContain("codingjourney");
  expect(body.styles).toContainEqual(expect.objectContaining({ key: "luminous-3d", look: "3d" }));
  expect(body.routines).toMatchObject([{ status: "planned" }]);
});

it("a routine with rules makes 3D, 2D and a carousel, and the carousel is queued as slides", async () => {
  await load("routine-rules");
  const id = stableUuid("routine-rules", "routine", "weekend");
  await approvePlan(ctx, id);
  for (let i = 0; i < 3; i++) await advanceRoutine(ctx, id);
  const slots = await getSlots(admin, SANDBOX, id);
  const made = slots.filter((s) => s.productionId);
  const productions = await admin
    .from("productions")
    .select("id, format, style, status")
    .eq("workspace_id", SANDBOX);
  const of = (postOfDay: number) => {
    const slot = made.find((s) => s.postOfDay === postOfDay);
    return productions.data?.find((p) => p.id === slot?.productionId);
  };
  expect(of(4)).toMatchObject({ format: "carousel", status: "ready" });
  expect([0, 2].flatMap((n) => of(n)?.style ?? [])).not.toContain("handmade-2d");
  expect(productions.data?.filter((p) => p.format === "video").length).toBeGreaterThan(0);

  const carousel = made.find((s) => s.postOfDay === 4);
  const { approveSlot } = await import("@/lib/routines/builder");
  await approveSlot(ctx, carousel?.id ?? "");
  const after = (await getSlots(admin, SANDBOX, id)).find((s) => s.id === carousel?.id);
  const queued = await admin
    .from("posts")
    .select("status, media_assets(slides, duration_s)")
    .eq("id", after?.postId ?? "")
    .single();
  expect(queued.data?.status).toBe("queued");
  expect((queued.data?.media_assets.slides as unknown[]).length).toBeGreaterThanOrEqual(2);
});
