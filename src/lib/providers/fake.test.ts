import { describe, expect, it } from "vitest";
import {
  FAKE_CONSENT_PATH,
  createFakeProvider,
  fakeAuthCode,
  fakeUserId,
  parseFakeAuthCode,
  createMemoryFakeStore,
  fakeInsights,
  type FakeAccountState,
  type FakeFailureMode,
} from "./fake";
import { ProviderError, type ProviderAccount } from "./types";

const ACCOUNT_ID = "acc-1";
const ctx: ProviderAccount = { accountId: ACCOUNT_ID, platformUserId: "u1", accessToken: "t" };

function setup(overrides: Partial<FakeAccountState> = {}) {
  const store = createMemoryFakeStore([
    {
      accountId: ACCOUNT_ID,
      handle: "codingjourney",
      followers: 1240,
      failureMode: null,
      failuresLeft: null,
      readyAfterChecks: 2,
      quotaLimit: 100,
      ...overrides,
    },
  ]);
  let now = new Date("2026-11-05T22:14:00Z");
  const provider = createFakeProvider({ store, now: () => now });
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
  };
  return { store, provider, advance };
}

async function publishOne(p: ReturnType<typeof setup>["provider"], video = "https://v/1.mp4") {
  const { containerId } = await p.createReelContainer(ctx, { videoUrl: video, caption: "Hi" });
  await p.getContainerStatus(ctx, containerId);
  await p.getContainerStatus(ctx, containerId);
  return { containerId, media: await p.publishContainer(ctx, containerId) };
}

async function rejection(promise: Promise<unknown>): Promise<ProviderError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ProviderError) return e;
    throw e;
  }
  throw new Error("expected the call to fail");
}

describe("fake provider: container progression", () => {
  it("finishes on the configured status check, then publishes once", async () => {
    const { provider } = setup({ readyAfterChecks: 3 });
    const { containerId } = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "Day 41",
    });
    expect(await provider.getContainerStatus(ctx, containerId)).toEqual({ state: "in_progress" });
    expect(await provider.getContainerStatus(ctx, containerId)).toEqual({ state: "in_progress" });
    expect(await provider.getContainerStatus(ctx, containerId)).toEqual({ state: "finished" });

    const first = await provider.publishContainer(ctx, containerId);
    expect(first.mediaId).toMatch(/^fake_media_/);
    expect(first.permalink).toContain("/codingjourney/reel/");
    // Publishing again returns the same media: never posted twice.
    expect(await provider.publishContainer(ctx, containerId)).toEqual(first);
    // And the container now reports that it is published.
    expect(await provider.getContainerStatus(ctx, containerId)).toEqual({ state: "published" });
  });

  it("records the cover it was handed (BC-43), null without one", async () => {
    const { provider, store } = setup();
    const withCover = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "With a cover",
      coverUrl: "/factory/fake/still-2.svg",
    });
    const without = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "Without",
    });
    expect((await store.getContainer(withCover.containerId))?.coverUrl).toBe(
      "/factory/fake/still-2.svg",
    );
    expect((await store.getContainer(without.containerId))?.coverUrl).toBeNull();
  });

  it("refuses to publish a container that is still processing", async () => {
    const { provider } = setup();
    const { containerId } = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "",
    });
    const err = await rejection(provider.publishContainer(ctx, containerId));
    expect(err.code).toBe("not_ready");
    expect(err.retryable).toBe(true);
  });

  it("is deterministic: same inputs, same ids", async () => {
    const a = await publishOne(setup().provider);
    const b = await publishOne(setup().provider);
    expect(a).toEqual(b);
  });

  it("makes a new container per call, even for the same video under a frozen clock", async () => {
    const { provider } = setup();
    const input = { videoUrl: "https://v/1.mp4", caption: "Same" };
    const a = await provider.createReelContainer(ctx, input);
    const b = await provider.createReelContainer(ctx, input);
    expect(a.containerId).not.toBe(b.containerId);
  });

  it("doesn't know another account's container", async () => {
    const { provider } = setup();
    const { containerId } = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "",
    });
    const err = await rejection(
      provider.getContainerStatus({ ...ctx, accountId: "other" }, containerId),
    );
    expect(err.code).toBe("not_found");
  });
});

describe("fake provider: quota and insights", () => {
  it("counts published posts in the last 24 hours and stops at the limit", async () => {
    const { provider, advance } = setup({ quotaLimit: 2 });
    await publishOne(provider, "https://v/1.mp4");
    advance(60_000);
    await publishOne(provider, "https://v/2.mp4");
    expect(await provider.getPublishingQuota(ctx)).toEqual({ used: 2, limit: 2, windowHours: 24 });

    advance(60_000);
    const err = await rejection(publishOne(provider, "https://v/3.mp4"));
    expect(err.code).toBe("quota_exhausted");

    advance(25 * 3_600_000);
    expect((await provider.getPublishingQuota(ctx)).used).toBe(0);
  });

  it("insights grow with time and are seeded by the media id", async () => {
    const { provider, advance } = setup();
    const { media } = await publishOne(provider);
    advance(3_600_000);
    const hour1 = await provider.getMediaInsights(ctx, media.mediaId ?? "");
    advance(47 * 3_600_000);
    const hour48 = await provider.getMediaInsights(ctx, media.mediaId ?? "");
    expect(hour48.views).toBeGreaterThan(hour1.views ?? Infinity);
    expect(hour48.likes).toBeGreaterThanOrEqual(hour1.likes ?? Infinity);
    expect(fakeInsights("m1", 1000, 10)).toEqual(fakeInsights("m1", 1000, 10));
    expect(fakeInsights("m1", 1000, 0).views).toBe(0);
  });

  it("returns the profile and follower count", async () => {
    const { provider } = setup();
    expect(await provider.getFollowerCount(ctx)).toBe(1240);
    expect((await provider.getProfile(ctx)).handle).toBe("codingjourney");
  });
});

describe("fake provider: failure modes", () => {
  it.each<[FakeFailureMode, string, boolean]>([
    ["token_expired", "token_expired", false],
    ["network", "network", true],
  ])("%s fails every call (code %s, retryable %s)", async (mode, code, retryable) => {
    const { provider } = setup({ failureMode: mode });
    for (const call of [
      provider.getProfile(ctx),
      provider.getFollowerCount(ctx),
      provider.refreshToken(ctx),
      provider.createReelContainer(ctx, { videoUrl: "https://v/1.mp4", caption: "" }),
    ]) {
      const err = await rejection(call);
      expect(err.code).toBe(code);
      expect(err.retryable).toBe(retryable);
      expect(err.userMessage.length).toBeGreaterThan(10);
    }
  });

  it("quota_exhausted fills the quota and blocks publishing", async () => {
    const { provider } = setup({ failureMode: "quota_exhausted" });
    expect(await provider.getPublishingQuota(ctx)).toEqual({
      used: 100,
      limit: 100,
      windowHours: 24,
    });
    const err = await rejection(publishOne(provider));
    expect(err.code).toBe("quota_exhausted");
    expect(err.retryable).toBe(true);
  });

  it("the quota check doesn't use up a limited quota_exhausted failure", async () => {
    const { provider } = setup({ failureMode: "quota_exhausted", failuresLeft: 1 });
    expect((await provider.getPublishingQuota(ctx)).used).toBe(100);
    expect((await provider.getPublishingQuota(ctx)).used).toBe(100);
    const err = await rejection(publishOne(provider));
    expect(err.code).toBe("quota_exhausted");
    expect((await provider.getPublishingQuota(ctx)).used).toBe(0);
  });

  it("aspect_ratio passes a video the store knows is 9:16 (a replaced video)", async () => {
    const { provider, store } = setup({ failureMode: "aspect_ratio", readyAfterChecks: 1 });
    const sizes: Record<string, { width: number; height: number }> = {
      "wide.mp4": { width: 1080, height: 1350 },
      "tall.mp4": { width: 1080, height: 1920 },
    };
    store.videoSize = (url) => Promise.resolve(sizes[url] ?? null);
    const wide = await provider.createReelContainer(ctx, { videoUrl: "wide.mp4", caption: "" });
    expect((await provider.getContainerStatus(ctx, wide.containerId)).state).toBe("error");
    const tall = await provider.createReelContainer(ctx, { videoUrl: "tall.mp4", caption: "" });
    expect((await provider.getContainerStatus(ctx, tall.containerId)).state).toBe("finished");
  });

  it("aspect_ratio ends the container in a non-retryable error", async () => {
    const { provider } = setup({ failureMode: "aspect_ratio" });
    const { containerId } = await provider.createReelContainer(ctx, {
      videoUrl: "https://v/1.mp4",
      caption: "",
    });
    const status = await provider.getContainerStatus(ctx, containerId);
    expect(status.state).toBe("error");
    if (status.state !== "error") return;
    expect(status.error.code).toBe("invalid_media");
    expect(status.error.retryable).toBe(false);
    expect(status.error.userMessage).toContain("9:16");
  });

  it("fails only `failuresLeft` times, then recovers", async () => {
    const { provider, store } = setup({ failureMode: "network", failuresLeft: 2 });
    await rejection(provider.getFollowerCount(ctx));
    await rejection(provider.getFollowerCount(ctx));
    expect(await provider.getFollowerCount(ctx)).toBe(1240);
    expect(store.accounts.get(ACCOUNT_ID)?.failuresLeft).toBe(0);
  });

  it("an account without fake settings is a clear error", async () => {
    const { provider } = setup();
    const err = await rejection(provider.getProfile({ ...ctx, accountId: "missing" }));
    expect(err.code).toBe("not_found");
  });
});

describe("fake provider: OAuth", () => {
  it("authorizeUrl opens the fake consent screen on the callback's site, with the state", () => {
    const { provider } = setup();
    const url = new URL(
      provider.authorizeUrl({ state: "s1", redirectUri: "http://localhost:3000/cb" }),
    );
    expect(url.origin).toBe("http://localhost:3000");
    expect(url.pathname).toBe(FAKE_CONSENT_PATH);
    expect(url.searchParams.get("state")).toBe("s1");
  });

  it("a consent code carries the user and the allowed scopes", async () => {
    const { provider } = setup();
    const code = fakeAuthCode({ handle: "new.creator", scopes: ["fake_basic", "fake_insights"] });
    const t = await provider.exchangeCode({ code, redirectUri: "http://x/cb" });
    expect(t.platformUserId).toBe(fakeUserId("new.creator"));
    expect(t.scopes).toEqual(["fake_basic", "fake_insights"]);
  });

  it("exchangeCode refuses a code the consent screen didn't make", async () => {
    const { provider } = setup();
    const err = await rejection(provider.exchangeCode({ code: "c", redirectUri: "http://x/cb" }));
    expect(err.code).toBe("unknown");
  });

  it("parseFakeAuthCode rejects junk and drops unknown scopes", () => {
    expect(parseFakeAuthCode("nope")).toBeNull();
    expect(parseFakeAuthCode("fake_code.!!!")).toBeNull();
    expect(parseFakeAuthCode(fakeAuthCode({ handle: "Bad Handle!", scopes: [] }))).toBeNull();
    const code = fakeAuthCode({ handle: "ok", scopes: ["fake_basic", "admin"] });
    expect(parseFakeAuthCode(code)).toEqual({ handle: "ok", scopes: ["fake_basic"] });
  });

  it("getProfile for a user who is connecting (no fake account yet) comes from the handle", async () => {
    const { provider } = setup();
    const p = await provider.getProfile({
      accountId: "",
      platformUserId: fakeUserId("new.creator"),
      accessToken: "t",
    });
    expect(p.handle).toBe("new.creator");
    expect(p.platformUserId).toBe(fakeUserId("new.creator"));
    expect(p.followers).toBeGreaterThan(0);
    // Deterministic.
    expect(
      (
        await provider.getProfile({
          accountId: "",
          platformUserId: fakeUserId("new.creator"),
          accessToken: "x",
        })
      ).followers,
    ).toBe(p.followers);
  });

  it("exchangeCode returns a 60-day token", async () => {
    const { provider } = setup();
    const code = fakeAuthCode({ handle: "someone", scopes: ["fake_basic"] });
    const t = await provider.exchangeCode({ code, redirectUri: "http://x/cb" });
    expect((t.expiresAt?.getTime() ?? 0) - new Date("2026-11-05T22:14:00Z").getTime()).toBe(
      60 * 24 * 3_600_000,
    );
    expect(t.platformUserId).toMatch(/^fake_user_/);
  });
});
