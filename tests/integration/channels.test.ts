import { randomBytes } from "node:crypto";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { credentialContext, decryptToken, encryptToken } from "@/lib/crypto/tokens";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { GOOGLE_TOKEN_URL, YOUTUBE_API, YOUTUBE_UPLOAD_URL } from "@/lib/providers/youtube";
import { createPublishDue } from "@/lib/scheduler/publish-due";
import { runTick, type TickSummary } from "@/lib/scheduler/tick";
import { FIXTURE_APP, FIXTURE_IG_USER, FIXTURE_TOKENS } from "../fixtures/instagram/handlers";
import { createPublishFixture } from "../fixtures/instagram/publish/server";
import { adminClient } from "./helpers";

// ADR 0010: an Instagram account with a linked YouTube channel. One due post goes out on both,
// through the real tick against the local database: Instagram played by its fixture, YouTube by
// the small fake below. Uses a throwaway brand in the Live workspace and removes it afterwards.

const admin = adminClient();
const LIVE = WORKSPACE_IDS.live;
const KEY = randomBytes(32);
const YT = { clientId: "cid", clientSecret: "secret" };
const SESSION_URL = "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=it";
const ids = {
  brand: "00000000-0000-4000-8000-00000000b210",
  account: "00000000-0000-4000-8000-00000000a210",
  channel: "00000000-0000-4000-8000-00000000a211",
  media: "00000000-0000-4000-8000-00000000c210",
  post: "00000000-0000-4000-8000-00000000d210",
};

/** YouTube: the uploaded videos and the calls made. */
const yt = {
  videos: new Map<string, { privacy: string; checks: number }>(),
  calls: { refresh: 0, upload: 0, update: 0 },
  bearer: new Set<string>(),
};

const server = setupServer(
  http.get("https://storage.test/*", () => HttpResponse.arrayBuffer(new Uint8Array(1024).buffer)),
  http.post(GOOGLE_TOKEN_URL, () => {
    yt.calls.refresh += 1;
    return HttpResponse.json({ access_token: "ya29.fresh", expires_in: 3600, scope: "" });
  }),
  http.post(YOUTUBE_UPLOAD_URL, ({ request }) => {
    yt.bearer.add(request.headers.get("authorization") ?? "");
    return new HttpResponse(null, { status: 200, headers: { Location: SESSION_URL } });
  }),
  http.put(SESSION_URL, () => {
    yt.calls.upload += 1;
    const id = `vid${yt.calls.upload}`;
    yt.videos.set(id, { privacy: "private", checks: 0 });
    return HttpResponse.json({ id });
  }),
  http.get(`${YOUTUBE_API}/videos`, ({ request }) => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    const v = yt.videos.get(id);
    if (!v) return HttpResponse.json({ items: [] });
    v.checks += 1;
    return HttpResponse.json({
      items: [{ id, status: { uploadStatus: "processed", privacyStatus: v.privacy } }],
    });
  }),
  http.put(`${YOUTUBE_API}/videos`, async ({ request }) => {
    yt.calls.update += 1;
    const body = (await request.json()) as { id: string; status: { privacyStatus: string } };
    const v = yt.videos.get(body.id);
    if (v) v.privacy = body.status.privacyStatus;
    return HttpResponse.json(body);
  }),
);

const step = () =>
  createPublishDue({
    instagram: FIXTURE_APP,
    youtube: YT,
    tiktok: null,
    tokenKey: KEY,
    signVideoUrl: (_db, path) => Promise.resolve(`https://storage.test/videos/${path}?token=s`),
  });

const tick = () =>
  runTick({ db: admin, workspaceIds: [LIVE], recordHeartbeat: false, steps: [step()] });

function total(summaries: TickSummary[], key: string): number {
  return summaries.reduce((n, s) => n + Number(s.steps.publishDue?.[key] ?? 0), 0);
}

async function cleanUp() {
  await admin.from("posts").delete().eq("workspace_id", LIVE).eq("media_id", ids.media);
  await admin.from("media_assets").delete().eq("workspace_id", LIVE).eq("id", ids.media);
  await admin.from("brands").delete().eq("workspace_id", LIVE).eq("id", ids.brand);
}

async function seed(channelStatus: "ready" | "needs_attention" = "ready") {
  await cleanUp();
  const steps = [
    admin.from("brands").insert({ id: ids.brand, workspace_id: LIVE, name: "ADR 0010 brand" }),
    admin.from("social_accounts").insert({
      id: ids.account,
      workspace_id: LIVE,
      brand_id: ids.brand,
      platform: "instagram",
      platform_user_id: FIXTURE_IG_USER.id,
      handle: "codingjourney.adr10",
      slots: ["09:00"],
      status: "ready",
    }),
    admin.from("oauth_credentials").insert({
      account_id: ids.account,
      workspace_id: LIVE,
      access_token_enc: encryptToken(FIXTURE_TOKENS.long, KEY, credentialContext(ids.account)),
    }),
    admin.from("social_accounts").insert({
      id: ids.channel,
      workspace_id: LIVE,
      brand_id: ids.brand,
      parent_account_id: ids.account,
      platform: "youtube",
      platform_user_id: "UC-adr10",
      handle: "codingjourney-yt",
      status: channelStatus,
    }),
    // An access token that has run out: the scheduler renews it before uploading.
    admin.from("oauth_credentials").insert({
      account_id: ids.channel,
      workspace_id: LIVE,
      access_token_enc: encryptToken("ya29.stale", KEY, credentialContext(ids.channel)),
      refresh_token_enc: encryptToken("1//refresh", KEY, credentialContext(ids.channel)),
      access_expires_at: new Date(Date.now() - 60_000).toISOString(),
    }),
    admin.from("media_assets").insert({
      id: ids.media,
      workspace_id: LIVE,
      storage_path: `live/adr10/${ids.post}.mp4`,
    }),
    admin.from("posts").insert({
      id: ids.post,
      workspace_id: LIVE,
      account_id: ids.account,
      media_id: ids.media,
      caption: "One video, three places #rust",
      tags: ["Trip"],
      timing: "pinned",
      scheduled_at: new Date(Date.now() - 60_000).toISOString(),
      status: "queued",
    }),
  ];
  for (const s of steps) {
    const { error } = await s;
    if (error) throw error;
  }
}

async function postsOfMedia() {
  const { data, error } = await admin
    .from("posts")
    .select("id, account_id, parent_post_id, status, timing, caption, tags, permalink")
    .eq("media_id", ids.media)
    .order("created_at");
  if (error) throw error;
  return data;
}

beforeAll(() => {
  server.listen({ onUnhandledRequest: "bypass" });
});
afterAll(async () => {
  await cleanUp();
  server.close();
});

describe("linked channels: one video, every platform", () => {
  beforeEach(() => {
    yt.videos.clear();
    yt.calls = { refresh: 0, upload: 0, update: 0 };
    yt.bearer.clear();
  });

  it("a due post gets one mirror on the channel, which uploads private and then goes public", async () => {
    const ig = createPublishFixture({ now: () => new Date() });
    server.use(...ig.handlers);
    await seed();

    // Tick 1: the Instagram post uploads, and its YouTube mirror is created (claimed next tick).
    const first = await tick();
    expect(total([first], "mirrored")).toBe(1);
    let posts = await postsOfMedia();
    expect(posts).toHaveLength(2);
    const mirror = posts.find((p) => p.parent_post_id === ids.post);
    expect(mirror).toMatchObject({
      account_id: ids.channel,
      status: "queued",
      timing: "pinned",
      caption: "One video, three places #rust",
      tags: ["Trip"],
    });

    // More ticks: Instagram publishes; YouTube renews its token, uploads, then switches to public.
    const later: TickSummary[] = [];
    for (let i = 0; i < 4; i += 1) later.push(await tick());
    expect(total(later, "mirrored")).toBe(0);
    posts = await postsOfMedia();
    expect(posts.map((p) => p.status)).toEqual(["published", "published"]);
    expect(posts.find((p) => p.parent_post_id)?.permalink).toBe(
      "https://www.youtube.com/shorts/vid1",
    );
    expect(yt.calls).toEqual({ refresh: 1, upload: 1, update: 1 });
    expect([...yt.bearer]).toEqual(["Bearer ya29.fresh"]);
    expect(yt.videos.get("vid1")?.privacy).toBe("public");

    // The renewed token was stored encrypted, with its new expiry.
    const cred = await admin
      .from("oauth_credentials")
      .select("access_token_enc, access_expires_at")
      .eq("account_id", ids.channel)
      .single();
    expect(
      decryptToken(cred.data?.access_token_enc ?? "", KEY, credentialContext(ids.channel)),
    ).toBe("ya29.fresh");
    expect(new Date(cred.data?.access_expires_at ?? 0).getTime()).toBeGreaterThan(Date.now());

    // Nothing is posted twice.
    const after = await Promise.all([tick(), tick()]);
    expect(total(after, "claimed")).toBe(0);
    expect(await postsOfMedia()).toHaveLength(2);
    expect(ig.calls.publish).toBe(1);
  });

  it("a channel that needs attention gets no mirror; Instagram still posts", async () => {
    const ig = createPublishFixture({ now: () => new Date() });
    server.use(...ig.handlers);
    await seed("needs_attention");
    for (let i = 0; i < 3; i += 1) await tick();
    const posts = await postsOfMedia();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.status).toBe("published");
    expect(yt.calls.upload).toBe(0);
    const log = await admin
      .from("job_log")
      .select("message")
      .eq("post_id", ids.post)
      .like("message", "Also posting%");
    expect(log.data ?? []).toEqual([]);
  });

  it("a channel can't link to a channel, and an account gets one channel per platform", async () => {
    await seed();
    const nested = await admin.from("social_accounts").insert({
      workspace_id: LIVE,
      brand_id: ids.brand,
      parent_account_id: ids.channel,
      platform: "tiktok",
      handle: "nested",
    });
    expect(nested.error?.message).toMatch(/can't have channels/);
    const second = await admin.from("social_accounts").insert({
      workspace_id: LIVE,
      brand_id: ids.brand,
      parent_account_id: ids.account,
      platform: "youtube",
      handle: "second-yt",
    });
    expect(second.error?.code).toBe("23505");
  });
});
