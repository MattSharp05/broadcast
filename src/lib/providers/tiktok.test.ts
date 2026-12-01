import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { connectionStatus } from "@/lib/domain/connect";
import {
  TIKTOK_API,
  TIKTOK_SCOPES,
  createTikTokProvider,
  parseTikTokJson,
  tiktokChunks,
  tiktokConfigFromEnv,
  tiktokTitle,
} from "./tiktok";
import { length } from "./text";
import { ProviderError, type ProviderAccount } from "./types";

const NOW = new Date("2026-12-01T10:00:00Z");
const CONFIG = { clientKey: "ck_test", clientSecret: "cs_test" };
const VIDEO_URL = "https://storage.test/videos/v1.mp4";
const UPLOAD_URL = "https://open-upload.tiktokapis.test/upload/?upload_id=1";
const VIDEO = new Uint8Array(2048).fill(7);
const OK = { code: "ok", message: "", log_id: "log" };

const provider = createTikTokProvider({ config: CONFIG, now: () => NOW });
const account: ProviderAccount = {
  accountId: "ch-1",
  platformUserId: "open-1",
  accessToken: "act.access",
  refreshToken: "rft.refresh",
};

interface Seen {
  init?: Record<string, unknown>;
  uploads: { range: string | null; size: number }[];
  token?: URLSearchParams;
}
let seen: Seen = { uploads: [] };

const handlers = [
  http.post(`${TIKTOK_API}/v2/oauth/token/`, async ({ request }) => {
    const form = new URLSearchParams(await request.text());
    seen.token = form;
    if (form.get("code") === "bad" || form.get("refresh_token") === "revoked") {
      return HttpResponse.json(
        { error: "invalid_grant", error_description: "expired" },
        { status: 400 },
      );
    }
    return HttpResponse.json({
      access_token: "act.new",
      expires_in: 86400,
      open_id: "open-1",
      refresh_expires_in: 31536000,
      refresh_token: "rft.new",
      scope: "user.info.basic,user.info.profile,user.info.stats,video.publish,video.list",
      token_type: "Bearer",
    });
  }),
  http.get(`${TIKTOK_API}/v2/user/info/`, () =>
    HttpResponse.json({
      data: {
        user: {
          open_id: "open-1",
          username: "codingjourney",
          display_name: "Coding Journey",
          avatar_url: "https://p16.tiktokcdn.test/a.jpg",
          follower_count: 1234,
        },
      },
      error: OK,
    }),
  ),
  http.post(`${TIKTOK_API}/v2/post/publish/creator_info/query/`, () =>
    HttpResponse.json({
      data: { privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] },
      error: OK,
    }),
  ),
  http.get(VIDEO_URL, () => HttpResponse.arrayBuffer(VIDEO.buffer)),
  http.post(`${TIKTOK_API}/v2/post/publish/video/init/`, async ({ request }) => {
    seen.init = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json({
      data: { publish_id: "v_pub_file~v2-1.123", upload_url: UPLOAD_URL },
      error: OK,
    });
  }),
  http.put(UPLOAD_URL, async ({ request }) => {
    seen.uploads.push({
      range: request.headers.get("content-range"),
      size: (await request.arrayBuffer()).byteLength,
    });
    return new HttpResponse(null, { status: 201 });
  }),
  http.post(`${TIKTOK_API}/v2/post/publish/status/fetch/`, () =>
    // A 19-digit post id: beyond 2^53, it must survive parsing exactly.
    HttpResponse.text(
      `{"data":{"status":"PUBLISH_COMPLETE","publicaly_available_post_id":[7451234567890123456]},"error":{"code":"ok"}}`,
      { headers: { "Content-Type": "application/json" } },
    ),
  ),
  http.post(`${TIKTOK_API}/v2/video/query/`, () =>
    HttpResponse.text(
      `{"data":{"videos":[{"id":7451234567890123456,"view_count":900,"like_count":80,"comment_count":5,"share_count":3}]},"error":{"code":"ok"}}`,
      { headers: { "Content-Type": "application/json" } },
    ),
  ),
];

const server = setupServer(...handlers);
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  seen = { uploads: [] };
});
afterAll(() => {
  server.close();
});

async function rejection(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ProviderError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
}

describe("tiktok: config and helpers", () => {
  it("reads the client key and secret from the environment", () => {
    expect(tiktokConfigFromEnv({ TIKTOK_CLIENT_KEY: " a ", TIKTOK_CLIENT_SECRET: "b" })).toEqual({
      clientKey: "a",
      clientSecret: "b",
    });
    expect(tiktokConfigFromEnv({ TIKTOK_CLIENT_KEY: "a" })).toBeNull();
  });

  it("uploads a video of up to 64 MB in one chunk, bigger ones in 10 MB chunks", () => {
    expect(tiktokChunks(2048)).toEqual({ chunkSize: 2048, count: 1 });
    expect(tiktokChunks(64 * 1024 * 1024)).toEqual({ chunkSize: 64 * 1024 * 1024, count: 1 });
    expect(tiktokChunks(95 * 1024 * 1024)).toEqual({ chunkSize: 10 * 1024 * 1024, count: 9 });
  });

  it("keeps 64-bit ids exact", () => {
    expect(parseTikTokJson(`{"publicaly_available_post_id":[7451234567890123456]}`)).toEqual({
      publicaly_available_post_id: ["7451234567890123456"],
    });
  });

  it("clips the caption to 2200 characters without splitting an emoji", () => {
    expect(length(tiktokTitle("🎬".repeat(2300)))).toBe(2200);
    expect(tiktokTitle("  hi #code  ")).toBe("hi #code");
  });
});

describe("tiktok: connecting", () => {
  it("opens TikTok's consent screen with every scope, the state and the redirect", () => {
    const url = new URL(
      provider.authorizeUrl({
        state: "s-1",
        redirectUri: "https://b.test/api/connect/tiktok/callback",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(url.searchParams.get("client_key")).toBe("ck_test");
    expect(url.searchParams.get("scope")).toBe(TIKTOK_SCOPES.join(","));
    expect(url.searchParams.get("state")).toBe("s-1");
    expect(url.toString()).not.toContain("cs_test");
  });

  it("swaps the code for a day-long access token and a year-long refresh token", async () => {
    const tokens = await provider.exchangeCode({ code: "c", redirectUri: "https://b.test/cb" });
    expect(seen.token?.get("grant_type")).toBe("authorization_code");
    expect(seen.token?.get("client_secret")).toBe("cs_test");
    expect(tokens).toMatchObject({
      accessToken: "act.new",
      refreshToken: "rft.new",
      platformUserId: "open-1",
    });
    expect(tokens.accessExpiresAt?.getTime()).toBe(NOW.getTime() + 86_400_000);
    expect(tokens.expiresAt?.getTime()).toBe(NOW.getTime() + 31_536_000_000);
    expect(connectionStatus({ platform: "tiktok", grantedScopes: tokens.scopes }).status).toBe(
      "ready",
    );
  });

  it("an expired code or revoked refresh token is an auth error", async () => {
    expect((await rejection(provider.exchangeCode({ code: "bad", redirectUri: "x" }))).code).toBe(
      "token_expired",
    );
    const e = await rejection(provider.refreshToken({ ...account, refreshToken: "revoked" }));
    expect(e.code).toBe("token_expired");
  });

  it("refreshes with the stored refresh token", async () => {
    const tokens = await provider.refreshToken(account);
    expect(seen.token?.get("grant_type")).toBe("refresh_token");
    expect(seen.token?.get("refresh_token")).toBe("rft.refresh");
    expect(tokens.refreshToken).toBe("rft.new");
  });

  it("reads the profile", async () => {
    expect(await provider.getProfile(account)).toMatchObject({
      platformUserId: "open-1",
      handle: "codingjourney",
      profileUrl: "https://www.tiktok.com/@codingjourney",
      followers: 1234,
    });
  });

  it("a missing permission needs attention", () => {
    expect(
      connectionStatus({ platform: "tiktok", grantedScopes: ["user.info.basic"] }).status,
    ).toBe("needs_attention");
  });
});

describe("tiktok: publishing", () => {
  it("asks creator_info, inits a FILE_UPLOAD post in public and uploads the bytes", async () => {
    const { containerId } = await provider.createReelContainer(account, {
      videoUrl: VIDEO_URL,
      caption: "Learn Rust in 60s #rust",
      isAiGenerated: true,
    });
    expect(containerId).toBe("v_pub_file~v2-1.123");
    expect(seen.init).toMatchObject({
      post_info: {
        title: "Learn Rust in 60s #rust",
        privacy_level: "PUBLIC_TO_EVERYONE",
        is_aigc: true,
      },
      source_info: {
        source: "FILE_UPLOAD",
        video_size: 2048,
        chunk_size: 2048,
        total_chunk_count: 1,
      },
    });
    expect(seen.uploads).toEqual([{ range: "bytes 0-2047/2048", size: 2048 }]);
  });

  it("posts as Only me when TikTok allows nothing else (an unaudited app)", async () => {
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/creator_info/query/`, () =>
        HttpResponse.json({ data: { privacy_level_options: ["SELF_ONLY"] }, error: OK }),
      ),
    );
    await provider.createReelContainer(account, { videoUrl: VIDEO_URL, caption: "x" });
    expect(seen.init).toMatchObject({ post_info: { privacy_level: "SELF_ONLY" } });
  });

  it("the daily posting limit waits without failing", async () => {
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/creator_info/query/`, () =>
        HttpResponse.json(
          { error: { code: "spam_risk_too_many_posts", message: "" } },
          { status: 403 },
        ),
      ),
    );
    const e = await rejection(provider.getPublishingQuota(account));
    expect(e.code).toBe("quota_exhausted");
    expect(e.retryable).toBe(true);
  });

  it("an invalid access token needs a reconnect", async () => {
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/creator_info/query/`, () =>
        HttpResponse.json(
          { error: { code: "access_token_invalid", message: "" } },
          { status: 401 },
        ),
      ),
    );
    expect((await rejection(provider.getPublishingQuota(account))).code).toBe("token_expired");
  });

  it("maps the post's status: processing, live, failed", async () => {
    expect(await provider.getContainerStatus(account, "p")).toEqual({ state: "published" });
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/status/fetch/`, () =>
        HttpResponse.json({ data: { status: "PROCESSING_UPLOAD" }, error: OK }),
      ),
    );
    expect(await provider.getContainerStatus(account, "p")).toEqual({ state: "in_progress" });
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/status/fetch/`, () =>
        HttpResponse.json({
          data: { status: "FAILED", fail_reason: "frame_rate_check_failed" },
          error: OK,
        }),
      ),
    );
    const s = await provider.getContainerStatus(account, "p");
    expect(s.state).toBe("error");
    if (s.state === "error") expect(s.error.code).toBe("invalid_media");
  });

  it("a live post gets its link", async () => {
    expect(await provider.publishContainer(account, "p")).toEqual({
      mediaId: "7451234567890123456",
      permalink: "https://www.tiktok.com/@codingjourney/video/7451234567890123456",
    });
  });

  it("a private post has no public id or link", async () => {
    server.use(
      http.post(`${TIKTOK_API}/v2/post/publish/status/fetch/`, () =>
        HttpResponse.json({ data: { status: "PUBLISH_COMPLETE" }, error: OK }),
      ),
    );
    expect(await provider.publishContainer(account, "p")).toEqual({
      mediaId: null,
      permalink: null,
    });
  });
});

describe("tiktok: stats", () => {
  it("reads views, likes, comments and shares", async () => {
    expect(await provider.getMediaInsights(account, "7451234567890123456")).toEqual({
      views: 900,
      reach: null,
      likes: 80,
      comments: 5,
      shares: 3,
      saves: null,
    });
  });

  it("reads the follower count", async () => {
    expect(await provider.getFollowerCount(account)).toBe(1234);
  });
});
