import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { connectionStatus } from "@/lib/domain/connect";
import { ProviderError, type ProviderAccount } from "./types";
import {
  GOOGLE_TOKEN_URL,
  YOUTUBE_API,
  YOUTUBE_SCOPES,
  YOUTUBE_UPLOAD_URL,
  createYouTubeProvider,
  youtubeConfigFromEnv,
  youtubeDescription,
  youtubeTitle,
} from "./youtube";

const NOW = new Date("2026-12-01T10:00:00Z");
const CONFIG = { clientId: "cid.apps.googleusercontent.com", clientSecret: "gsecret" };
const VIDEO_URL = "https://storage.test/videos/v1.mp4";
const SESSION_URL = "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc";
const VIDEO = new Uint8Array(4096).fill(3);

const provider = createYouTubeProvider({ config: CONFIG, now: () => NOW });
const account: ProviderAccount = {
  accountId: "ch-2",
  platformUserId: "UC123",
  accessToken: "ya29.access",
  refreshToken: "1//refresh",
};

interface Seen {
  token?: URLSearchParams;
  metadata?: Record<string, unknown>;
  uploadedBytes?: number;
  update?: Record<string, unknown>;
}
let seen: Seen = {};
let videoStatus: Record<string, unknown> = {
  uploadStatus: "processed",
  privacyStatus: "private",
  license: "youtube",
  embeddable: true,
  publicStatsViewable: true,
  selfDeclaredMadeForKids: false,
  containsSyntheticMedia: true,
};

const server = setupServer(
  http.post(GOOGLE_TOKEN_URL, async ({ request }) => {
    const form = new URLSearchParams(await request.text());
    seen.token = form;
    if (form.get("refresh_token") === "revoked") {
      return HttpResponse.json({ error: "invalid_grant" }, { status: 400 });
    }
    return HttpResponse.json({
      access_token: "ya29.new",
      expires_in: 3599,
      ...(form.get("grant_type") === "authorization_code" ? { refresh_token: "1//new" } : {}),
      scope: YOUTUBE_SCOPES.join(" "),
      token_type: "Bearer",
    });
  }),
  http.get(`${YOUTUBE_API}/channels`, () =>
    HttpResponse.json({
      items: [
        {
          id: "UC123",
          snippet: {
            title: "Coding Journey",
            customUrl: "@codingjourney",
            thumbnails: { default: { url: "https://yt3.test/a.jpg" } },
          },
          statistics: { subscriberCount: "5321" },
        },
      ],
    }),
  ),
  http.get(VIDEO_URL, () => HttpResponse.arrayBuffer(VIDEO.buffer)),
  http.post(YOUTUBE_UPLOAD_URL, async ({ request }) => {
    seen.metadata = (await request.json()) as Record<string, unknown>;
    return new HttpResponse(null, { status: 200, headers: { Location: SESSION_URL } });
  }),
  http.put(SESSION_URL, async ({ request }) => {
    seen.uploadedBytes = (await request.arrayBuffer()).byteLength;
    return HttpResponse.json({ id: "vid123", status: { uploadStatus: "uploaded" } });
  }),
  http.get(`${YOUTUBE_API}/videos`, ({ request }) => {
    const part = new URL(request.url).searchParams.get("part") ?? "";
    if (part.includes("statistics")) {
      return HttpResponse.json({
        items: [
          { id: "vid123", statistics: { viewCount: "1500", likeCount: "90", commentCount: "4" } },
        ],
      });
    }
    return HttpResponse.json({ items: [{ id: "vid123", status: videoStatus }] });
  }),
  http.put(`${YOUTUBE_API}/videos`, async ({ request }) => {
    seen.update = (await request.json()) as Record<string, unknown>;
    return HttpResponse.json(seen.update);
  }),
);
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  seen = {};
  videoStatus = { ...videoStatus, uploadStatus: "processed", privacyStatus: "private" };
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

describe("youtube: helpers", () => {
  it("reads the OAuth client from the environment", () => {
    expect(youtubeConfigFromEnv({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toEqual({
      clientId: "a",
      clientSecret: "b",
    });
    expect(youtubeConfigFromEnv({})).toBeNull();
  });

  it("titles the Short from the caption's first line, without hashtags, plus #Shorts", () => {
    expect(youtubeTitle("Learn Rust in 60s #rust #code\nMore below")).toBe(
      "Learn Rust in 60s #Shorts",
    );
    expect(youtubeTitle("#only #tags")).toBe("New video #Shorts");
    expect(youtubeTitle("a <b> c")).toBe("a b c #Shorts");
    const long = youtubeTitle("word ".repeat(40));
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith("…")).toBe(true);
  });

  it("keeps the whole caption as the description, without < and >", () => {
    expect(youtubeDescription(" Hi <there>\n#rust ")).toBe("Hi there\n#rust");
  });
});

describe("youtube: connecting", () => {
  it("asks for offline access with consent, so a refresh token always comes back", () => {
    const url = new URL(provider.authorizeUrl({ state: "s", redirectUri: "https://b.test/cb" }));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("scope")).toBe(YOUTUBE_SCOPES.join(" "));
    expect(url.toString()).not.toContain("gsecret");
  });

  it("swaps the code for an hour-long access token and a refresh token without expiry", async () => {
    const tokens = await provider.exchangeCode({ code: "c", redirectUri: "https://b.test/cb" });
    expect(tokens.refreshToken).toBe("1//new");
    expect(tokens.expiresAt).toBeNull();
    expect(tokens.accessExpiresAt?.getTime()).toBe(NOW.getTime() + 3_599_000);
    expect(connectionStatus({ platform: "youtube", grantedScopes: tokens.scopes }).status).toBe(
      "ready",
    );
  });

  it("refuses a sign-in without a refresh token", async () => {
    server.use(
      http.post(GOOGLE_TOKEN_URL, () =>
        HttpResponse.json({ access_token: "ya29", expires_in: 3600, scope: "" }),
      ),
    );
    const e = await rejection(provider.exchangeCode({ code: "c", redirectUri: "x" }));
    expect(e.userMessage).toMatch(/lasting access/);
  });

  it("a revoked refresh token is an auth error", async () => {
    const e = await rejection(provider.refreshToken({ ...account, refreshToken: "revoked" }));
    expect(e.code).toBe("token_expired");
  });

  it("reads the channel as the profile", async () => {
    expect(await provider.getProfile(account)).toMatchObject({
      platformUserId: "UC123",
      handle: "codingjourney",
      profileUrl: "https://www.youtube.com/@codingjourney",
      followers: 5321,
    });
  });

  it("a Google account without a channel is refused with the fix", async () => {
    server.use(http.get(`${YOUTUBE_API}/channels`, () => HttpResponse.json({ items: [] })));
    const e = await rejection(provider.getProfile(account));
    expect(e.code).toBe("unsupported");
  });
});

describe("youtube: publishing", () => {
  it("uploads the video private with a resumable upload", async () => {
    const { containerId } = await provider.createReelContainer(account, {
      videoUrl: VIDEO_URL,
      caption: "Learn Rust #rust",
      isAiGenerated: true,
    });
    expect(containerId).toBe("vid123");
    expect(seen.uploadedBytes).toBe(4096);
    expect(seen.metadata).toMatchObject({
      snippet: { title: "Learn Rust #Shorts", description: "Learn Rust #rust" },
      status: {
        privacyStatus: "private",
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: true,
      },
    });
  });

  it("the daily quota waits without failing", async () => {
    server.use(
      http.post(YOUTUBE_UPLOAD_URL, () =>
        HttpResponse.json(
          { error: { code: 403, message: "quota", errors: [{ reason: "quotaExceeded" }] } },
          { status: 403 },
        ),
      ),
    );
    const e = await rejection(
      provider.createReelContainer(account, { videoUrl: VIDEO_URL, caption: "x" }),
    );
    expect(e.code).toBe("quota_exhausted");
  });

  it("maps processing, processed, public and rejected", async () => {
    expect(await provider.getContainerStatus(account, "vid123")).toEqual({ state: "finished" });
    videoStatus = { ...videoStatus, uploadStatus: "uploaded" };
    expect(await provider.getContainerStatus(account, "vid123")).toEqual({ state: "in_progress" });
    videoStatus = { ...videoStatus, privacyStatus: "public" };
    expect(await provider.getContainerStatus(account, "vid123")).toEqual({ state: "published" });
    videoStatus = { ...videoStatus, uploadStatus: "rejected", rejectionReason: "duplicate" };
    const s = await provider.getContainerStatus(account, "vid123");
    expect(s.state).toBe("error");
  });

  it("publishing switches it to public and keeps the other status fields", async () => {
    expect(await provider.publishContainer(account, "vid123")).toEqual({
      mediaId: "vid123",
      permalink: "https://www.youtube.com/shorts/vid123",
    });
    expect(seen.update).toEqual({
      id: "vid123",
      status: {
        privacyStatus: "public",
        license: "youtube",
        embeddable: true,
        publicStatsViewable: true,
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: true,
      },
    });
  });

  it("an already public video isn't updated again", async () => {
    videoStatus = { ...videoStatus, privacyStatus: "public" };
    await provider.publishContainer(account, "vid123");
    expect(seen.update).toBeUndefined();
  });
});

describe("youtube: stats", () => {
  it("reads views, likes and comments", async () => {
    expect(await provider.getMediaInsights(account, "vid123")).toEqual({
      views: 1500,
      reach: null,
      likes: 90,
      comments: 4,
      shares: null,
      saves: null,
    });
  });

  it("reads subscribers as followers", async () => {
    expect(await provider.getFollowerCount(account)).toBe(5321);
  });
});
