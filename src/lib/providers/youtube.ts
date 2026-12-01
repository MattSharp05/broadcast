import {
  ProviderError,
  type ContainerStatus,
  type MediaInsights,
  type Profile,
  type ProviderAccount,
  type PublishedMedia,
  type PublishingQuota,
  type SocialProvider,
  type TokenSet,
} from "./types";
import { clip, length } from "./text";

/**
 * The YouTube SocialProvider: Google OAuth 2 (web server flow, offline access) and the YouTube
 * Data API v3 (ADR 0010). The only module that talks to Google (CLAUDE.md → Conventions).
 *
 * - Connect: Google's consent screen with `access_type=offline&prompt=consent`, so the code gives
 *   a refresh token. Access tokens last an hour and are renewed on use
 *   (src/lib/scheduler/provider-account.ts); the refresh token has no set expiry (as long as the
 *   Google Cloud app is "In production", not "Testing", where it lasts 7 days).
 * - Publish, in two steps so a video is never public twice: the video is uploaded **private**
 *   with a resumable upload (the "container" is the video id), and once YouTube has processed it,
 *   `publishContainer` switches it to public. A vertical video of up to 3 minutes is a Short.
 *   Uploads have a daily allowance per Google Cloud project (Google's quota guide gives a default
 *   of 100 videos.insert calls a day; older projects counted 1,600 of 10,000 units per upload);
 *   every other call here costs 1 unit.
 * - Until Google has audited the project ("YouTube API Services – Audit and Quota Extension"),
 *   videos it uploads stay private whatever Broadcast asks.
 *
 * Tokens travel only between this server and Google; error messages never include one.
 */

export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos";
/** Upload (youtube.upload) and manage: read the channel and stats, switch a video to public. */
export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube",
] as const;
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 45_000;
/** Shown as the daily upload limit (Google's default videos.insert allowance per project). */
export const YOUTUBE_DAILY_UPLOADS = 100;
const TITLE_MAX = 100;
const DESCRIPTION_MAX = 5000;
/** "People & Blogs": YouTube needs a category; the channel owner can change it later. */
const CATEGORY_ID = "22";

export interface YouTubeConfig {
  /** The Google Cloud OAuth client's Client ID (APIs & Services → Credentials). */
  clientId: string;
  /** Its Client secret. Server only. */
  clientSecret: string;
}

export interface YouTubeProviderDeps {
  config: YouTubeConfig;
  now: () => Date;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET from the environment, or null when one is missing. */
export function youtubeConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): YouTubeConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export const YOUTUBE_NOT_CONFIGURED_MESSAGE =
  "YouTube isn't set up on this server yet: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing. Add them in the Vercel project settings.";

const err = {
  network: (detail?: string) =>
    new ProviderError({
      code: "network",
      retryable: true,
      userMessage: "Couldn't reach YouTube. Broadcast will try again in a few minutes.",
      message: detail,
    }),
  tokenExpired: (detail?: string) =>
    new ProviderError({
      code: "token_expired",
      retryable: false,
      userMessage:
        "YouTube access expired or was removed. Reconnect the YouTube channel to resume posting.",
      message: detail,
    }),
  noPermission: (detail?: string) =>
    new ProviderError({
      code: "token_expired",
      retryable: false,
      userMessage:
        "Broadcast isn't allowed to upload to this YouTube channel. Reconnect it and tick every permission.",
      message: detail,
    }),
  quota: (detail?: string) =>
    new ProviderError({
      code: "quota_exhausted",
      retryable: true,
      userMessage:
        "YouTube's daily upload quota for Broadcast is used up. Posting resumes when it resets (midnight Pacific time).",
      message: detail,
    }),
  rateLimited: (detail?: string) =>
    new ProviderError({
      code: "quota_exhausted",
      retryable: true,
      userMessage: "YouTube is limiting requests right now. Broadcast will try again later.",
      message: detail,
    }),
  rejected: (detail?: string) =>
    new ProviderError({
      code: "unknown",
      retryable: false,
      userMessage: "YouTube didn't accept the request.",
      message: detail,
    }),
  noChannel: () =>
    new ProviderError({
      code: "unsupported",
      retryable: false,
      userMessage:
        "This Google account has no YouTube channel. Create one at youtube.com, then connect again.",
    }),
  gone: () =>
    new ProviderError({
      code: "not_found",
      retryable: false,
      userMessage: "YouTube no longer has this video.",
    }),
};

interface GoogleErrorBody {
  error?:
    string | { code?: number; message?: string; errors?: { reason?: string }[]; status?: string };
  error_description?: string;
}

/** Maps a Google error answer to a ProviderError. */
export function youtubeError(status: number, body: unknown, label: string): ProviderError {
  const b = (body ?? {}) as GoogleErrorBody;
  if (typeof b.error === "string") {
    const detail = `Google ${label} ${status}: ${b.error} ${b.error_description ?? ""}`.trim();
    if (b.error === "invalid_grant" || b.error === "unauthorized_client") {
      return err.tokenExpired(detail);
    }
    return status >= 500 ? err.network(detail) : err.rejected(detail);
  }
  const reason = b.error?.errors?.[0]?.reason ?? "";
  const detail = `YouTube ${label} ${status}: ${reason} ${b.error?.message ?? ""}`.trim();
  if (status === 401) return err.tokenExpired(detail);
  if (
    reason === "quotaExceeded" ||
    reason === "uploadLimitExceeded" ||
    reason === "dailyLimitExceeded"
  ) {
    return err.quota(detail);
  }
  if (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded" || status === 429) {
    return err.rateLimited(detail);
  }
  if (reason === "youtubeSignupRequired") return err.noChannel();
  if (reason === "insufficientPermissions" || reason === "forbidden" || status === 403) {
    return err.noPermission(detail);
  }
  if (reason === "videoNotFound" || status === 404) return err.gone();
  if (/invalid(Title|Description|Tags|CategoryId)|mediaBody|invalidVideo/i.test(reason)) {
    return new ProviderError({
      code: "invalid_media",
      retryable: false,
      userMessage:
        "YouTube rejected the video or its caption. Check the caption and the file, then add it again.",
      message: detail,
    });
  }
  if (status >= 500) return err.network(detail);
  return err.rejected(detail);
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function asCount(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/**
 * The Short's title: the caption's first line without hashtags, at most 100 characters, no `<`
 * or `>` (YouTube refuses them), with #Shorts when it fits. Never empty.
 */
export function youtubeTitle(caption: string): string {
  const firstLine = caption.split("\n").find((l) => l.trim()) ?? "";
  const words = firstLine
    .replace(/[<>]/g, "")
    .split(/\s+/)
    .filter((w) => w && !w.startsWith("#"));
  let title = words.join(" ").trim();
  if (!title) title = "New video";
  if (length(title) > TITLE_MAX) title = clip(title, TITLE_MAX - 1).trimEnd() + "…";
  const withTag = `${title} #Shorts`;
  return length(withTag) <= TITLE_MAX ? withTag : title;
}

/** The whole caption as the description (YouTube refuses `<` and `>`). */
export function youtubeDescription(caption: string): string {
  return clip(caption.replace(/[<>]/g, "").trim(), DESCRIPTION_MAX);
}

/** The status fields videos.update keeps only when they are sent again. */
const WRITABLE_STATUS = [
  "license",
  "embeddable",
  "publicStatsViewable",
  "selfDeclaredMadeForKids",
  "containsSyntheticMedia",
] as const;

interface VideoStatus {
  uploadStatus?: string;
  privacyStatus?: string;
  failureReason?: string;
  rejectionReason?: string;
  publishAt?: string;
  [key: string]: unknown;
}

interface VideoItem {
  id?: string;
  status?: VideoStatus;
  processingDetails?: { processingStatus?: string };
  statistics?: Record<string, unknown>;
}

export function createYouTubeProvider(deps: YouTubeProviderDeps): SocialProvider {
  const { config } = deps;
  // Looked up per call, so a test server that patches fetch later still sees the requests.
  const doFetch: typeof fetch = (input, init) => (deps.fetch ?? fetch)(input, init);
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;

  async function request(
    url: string,
    init: RequestInit & { timeout?: number },
    label: string,
  ): Promise<{ res: Response; body: unknown }> {
    let res: Response;
    try {
      res = await doFetch(url, { ...init, signal: AbortSignal.timeout(init.timeout ?? timeoutMs) });
    } catch {
      throw err.network(`YouTube ${label}: no answer`);
    }
    const text = await res.text();
    let body: unknown = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      if (!res.ok) throw youtubeError(res.status, {}, label);
      throw err.rejected(`YouTube ${label}: unreadable answer`);
    }
    if (!res.ok) throw youtubeError(res.status, body, label);
    return { res, body };
  }

  function auth(account: ProviderAccount): Record<string, string> {
    return { Authorization: `Bearer ${account.accessToken}` };
  }

  async function token(
    form: Record<string, string>,
    label: string,
  ): Promise<Record<string, unknown>> {
    const { body } = await request(
      GOOGLE_TOKEN_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          ...form,
        }).toString(),
      },
      label,
    );
    return body as Record<string, unknown>;
  }

  function tokenSet(raw: Record<string, unknown>, refreshToken: string | null): TokenSet {
    const accessToken = asString(raw.access_token);
    if (!accessToken) throw err.rejected("Google token: no access token in the answer");
    const seconds = asCount(raw.expires_in) ?? 3600;
    return {
      accessToken,
      refreshToken: asString(raw.refresh_token) ?? refreshToken,
      accessExpiresAt: new Date(deps.now().getTime() + seconds * 1000),
      expiresAt: null,
      // Filled in from the channel (getProfile) by the connect callback.
      platformUserId: "",
      scopes: (asString(raw.scope) ?? "").split(/\s+/).filter(Boolean),
    };
  }

  async function myChannel(account: ProviderAccount, parts: string) {
    const { body } = await request(
      `${YOUTUBE_API}/channels?part=${parts}&mine=true`,
      { headers: auth(account) },
      "channel",
    );
    const item = (body as { items?: Record<string, unknown>[] }).items?.[0];
    if (!item) throw err.noChannel();
    return item as {
      id?: string;
      snippet?: { title?: string; customUrl?: string; thumbnails?: { default?: { url?: string } } };
      statistics?: { subscriberCount?: string };
    };
  }

  async function video(
    account: ProviderAccount,
    id: string,
    parts: string,
  ): Promise<VideoItem | null> {
    const { body } = await request(
      `${YOUTUBE_API}/videos?part=${parts}&id=${encodeURIComponent(id)}`,
      { headers: auth(account) },
      "video",
    );
    return (body as { items?: VideoItem[] }).items?.[0] ?? null;
  }

  async function download(videoUrl: string): Promise<Uint8Array<ArrayBuffer>> {
    let res: Response;
    try {
      res = await doFetch(videoUrl, { signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
    } catch {
      throw err.network("Reading the video from Storage: no answer");
    }
    if (!res.ok) throw err.network(`Reading the video from Storage: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  return {
    platform: "youtube",

    authorizeUrl({ state, redirectUri }) {
      const url = new URL(GOOGLE_AUTHORIZE_URL);
      url.searchParams.set("client_id", config.clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", YOUTUBE_SCOPES.join(" "));
      // A refresh token every time (offline + consent), so a reconnect always stores a fresh one.
      url.searchParams.set("access_type", "offline");
      url.searchParams.set("prompt", "consent");
      url.searchParams.set("include_granted_scopes", "true");
      url.searchParams.set("state", state);
      return url.toString();
    },

    async exchangeCode({ code, redirectUri }) {
      const raw = await token(
        { code, grant_type: "authorization_code", redirect_uri: redirectUri },
        "token",
      );
      const set = tokenSet(raw, null);
      if (!set.refreshToken) {
        throw new ProviderError({
          code: "unknown",
          retryable: false,
          userMessage:
            "Google didn't give Broadcast lasting access. Remove Broadcast at myaccount.google.com → Security → Third-party connections, then connect again.",
          message: "Google token: no refresh token",
        });
      }
      return set;
    },

    async refreshToken(account) {
      if (!account.refreshToken) throw err.tokenExpired("Google refresh: no refresh token stored");
      const raw = await token(
        { grant_type: "refresh_token", refresh_token: account.refreshToken },
        "refresh",
      );
      return {
        ...tokenSet(raw, account.refreshToken),
        platformUserId: account.platformUserId ?? "",
      };
    },

    async getProfile(account): Promise<Profile> {
      const channel = await myChannel(account, "snippet,statistics");
      const id = channel.id ?? account.platformUserId ?? "";
      const custom = channel.snippet?.customUrl?.replace(/^@/, "") ?? null;
      return {
        platformUserId: id,
        handle: custom ?? channel.snippet?.title ?? "youtube",
        profileUrl: custom
          ? `https://www.youtube.com/@${custom}`
          : `https://www.youtube.com/channel/${id}`,
        followers: asCount(channel.statistics?.subscriberCount) ?? 0,
        pictureUrl: channel.snippet?.thumbnails?.default?.url ?? null,
      };
    },

    getPublishingQuota(): Promise<PublishingQuota> {
      // No API call (each would spend quota). A used-up quota shows as quotaExceeded on upload.
      return Promise.resolve({ used: 0, limit: YOUTUBE_DAILY_UPLOADS, windowHours: 24 });
    },

    async createReelContainer(account, input) {
      const bytes = await download(input.videoUrl);
      if (bytes.length === 0) throw err.network("The video file is empty");
      const metadata = {
        snippet: {
          title: youtubeTitle(input.caption),
          description: youtubeDescription(input.caption),
          categoryId: CATEGORY_ID,
        },
        status: {
          // Public only once processed (publishContainer): a lost answer never means two Shorts.
          privacyStatus: "private",
          selfDeclaredMadeForKids: false,
          containsSyntheticMedia: input.isAiGenerated ?? false,
        },
      };
      const start = await request(
        `${YOUTUBE_UPLOAD_URL}?uploadType=resumable&part=snippet,status`,
        {
          method: "POST",
          headers: {
            ...auth(account),
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": String(bytes.length),
            "X-Upload-Content-Type": "video/mp4",
          },
          body: JSON.stringify(metadata),
        },
        "upload start",
      );
      const session = start.res.headers.get("location");
      if (!session) throw err.rejected("YouTube upload start: no upload session");
      const done = await request(
        session,
        {
          method: "PUT",
          headers: { ...auth(account), "Content-Type": "video/mp4" },
          body: bytes,
          timeout: UPLOAD_TIMEOUT_MS,
        },
        "upload",
      );
      const id = asString((done.body as { id?: unknown }).id);
      if (!id) throw err.rejected("YouTube upload: no video id");
      return { containerId: id };
    },

    async getContainerStatus(account, containerId): Promise<ContainerStatus> {
      const item = await video(account, containerId, "status,processingDetails");
      if (!item) return { state: "error", error: err.gone() };
      const s = item.status ?? {};
      if (
        s.uploadStatus === "rejected" ||
        s.uploadStatus === "failed" ||
        s.uploadStatus === "deleted"
      ) {
        const why = s.rejectionReason ?? s.failureReason ?? s.uploadStatus;
        return {
          state: "error",
          error: new ProviderError({
            code: s.uploadStatus === "failed" ? "network" : "invalid_media",
            retryable: s.uploadStatus === "failed",
            userMessage:
              s.uploadStatus === "rejected"
                ? `YouTube rejected the video (${why}). Check it in YouTube Studio.`
                : "YouTube couldn't process the video. Broadcast will upload it again.",
            message: `YouTube upload ${s.uploadStatus}: ${why}`,
          }),
        };
      }
      if (s.privacyStatus === "public") return { state: "published" };
      const processing = item.processingDetails?.processingStatus;
      if (s.uploadStatus === "processed" || processing === "succeeded")
        return { state: "finished" };
      if (processing === "failed" || processing === "terminated") {
        return {
          state: "error",
          error: new ProviderError({
            code: "invalid_media",
            retryable: false,
            userMessage:
              "YouTube couldn't process the video. Export it as MP4 (H.264, AAC) and add it again.",
            message: `YouTube processing ${processing}`,
          }),
        };
      }
      return { state: "in_progress" };
    },

    async publishContainer(account, containerId): Promise<PublishedMedia> {
      const item = await video(account, containerId, "status");
      if (!item) throw err.gone();
      const permalink = `https://www.youtube.com/shorts/${containerId}`;
      if (item.status?.privacyStatus === "public") return { mediaId: containerId, permalink };
      // videos.update replaces the whole status part: send its writable fields back with only the
      // privacy changed.
      const current = item.status ?? {};
      const status: Record<string, unknown> = { privacyStatus: "public" };
      for (const key of WRITABLE_STATUS) {
        if (current[key] !== undefined) status[key] = current[key];
      }
      status.privacyStatus = "public";
      await request(
        `${YOUTUBE_API}/videos?part=status`,
        {
          method: "PUT",
          headers: { ...auth(account), "Content-Type": "application/json; charset=UTF-8" },
          body: JSON.stringify({ id: containerId, status }),
        },
        "publish",
      );
      return { mediaId: containerId, permalink };
    },

    async getMediaInsights(account, mediaId): Promise<MediaInsights> {
      const item = await video(account, mediaId, "statistics");
      if (!item) throw err.gone();
      const s = item.statistics ?? {};
      return {
        views: asCount(s.viewCount),
        reach: null,
        likes: asCount(s.likeCount),
        comments: asCount(s.commentCount),
        shares: null,
        saves: null,
      };
    },

    async getFollowerCount(account) {
      const channel = await myChannel(account, "statistics");
      return asCount(channel.statistics?.subscriberCount) ?? 0;
    },
  };
}
