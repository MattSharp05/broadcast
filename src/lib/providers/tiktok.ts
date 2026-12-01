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
import { clip } from "./text";

/**
 * The TikTok SocialProvider: Login Kit for Web (OAuth 2) and the Content Posting API's Direct Post
 * (ADR 0010). The only module that talks to TikTok (CLAUDE.md → Conventions).
 *
 * - Connect: `www.tiktok.com/v2/auth/authorize/` → code → `oauth/token/` gives a 24-hour access
 *   token and a 365-day refresh token. The access token is renewed on use
 *   (src/lib/scheduler/provider-account.ts); the refresh token is renewed by the refreshTokens step
 *   before it runs out, since every refresh hands back a fresh one.
 * - Publish: `creator_info/query` (required before every post; says which privacy levels the
 *   creator allows), `video/init` with FILE_UPLOAD, then the video bytes are PUT to TikTok's upload
 *   URL. TikTok publishes on its own once it has processed the upload, so the "container" is the
 *   `publish_id` and `status/fetch` tells when it is live. The file is uploaded rather than pulled
 *   from a URL because PULL_FROM_URL needs a verified domain, and the video lives on Supabase.
 * - Until TikTok has audited the app, it only allows "Only me" posts: Broadcast then posts
 *   privately (the only option creator_info offers) and the post has no public link.
 *
 * Tokens travel only between this server and TikTok; error messages never include one.
 */

export const TIKTOK_AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
export const TIKTOK_API = "https://open.tiktokapis.com";
/** Every scope Broadcast asks for (src/lib/domain/connect.ts checks the granted ones). */
export const TIKTOK_SCOPES = [
  "user.info.basic",
  "user.info.profile",
  "user.info.stats",
  "video.publish",
  "video.list",
] as const;
const TIMEOUT_MS = 15_000;
/** Uploads get longer: the whole video goes up in one request when it fits. */
const UPLOAD_TIMEOUT_MS = 45_000;
/** TikTok takes a file of up to 64 MB as one chunk; bigger ones go up in 10 MB chunks. */
const SINGLE_CHUNK_MAX = 64 * 1024 * 1024;
const CHUNK_SIZE = 10 * 1024 * 1024;
/** TikTok caps API posts per creator per day (about 15; it answers spam_risk_too_many_posts). */
export const TIKTOK_DAILY_POSTS = 15;
const TITLE_MAX = 2200;

export interface TikTokConfig {
  /** The app's Client key (developers.tiktok.com → the app → App details). */
  clientKey: string;
  /** The app's Client secret. Server only. */
  clientSecret: string;
}

export interface TikTokProviderDeps {
  config: TikTokConfig;
  now: () => Date;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** TIKTOK_CLIENT_KEY + TIKTOK_CLIENT_SECRET from the environment, or null when one is missing. */
export function tiktokConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): TikTokConfig | null {
  const clientKey = env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = env.TIKTOK_CLIENT_SECRET?.trim();
  if (!clientKey || !clientSecret) return null;
  return { clientKey, clientSecret };
}

export const TIKTOK_NOT_CONFIGURED_MESSAGE =
  "TikTok isn't set up on this server yet: TIKTOK_CLIENT_KEY or TIKTOK_CLIENT_SECRET is missing. Add them in the Vercel project settings.";

const err = {
  network: (detail?: string) =>
    new ProviderError({
      code: "network",
      retryable: true,
      userMessage: "Couldn't reach TikTok. Broadcast will try again in a few minutes.",
      message: detail,
    }),
  tokenExpired: (detail?: string) =>
    new ProviderError({
      code: "token_expired",
      retryable: false,
      userMessage:
        "TikTok access expired or was removed. Reconnect the TikTok channel to resume posting.",
      message: detail,
    }),
  noPermission: (detail?: string) =>
    new ProviderError({
      code: "token_expired",
      retryable: false,
      userMessage:
        "Broadcast isn't allowed to post on this TikTok account. Reconnect it and allow every permission.",
      message: detail,
    }),
  rateLimited: (detail?: string) =>
    new ProviderError({
      code: "quota_exhausted",
      retryable: true,
      userMessage: "TikTok is limiting requests for this account. Broadcast will try again later.",
      message: detail,
    }),
  tooManyPosts: (detail?: string) =>
    new ProviderError({
      code: "quota_exhausted",
      retryable: true,
      userMessage:
        "This TikTok account has reached TikTok's daily posting limit. Posting resumes when it frees up.",
      message: detail,
    }),
  rejected: (detail?: string) =>
    new ProviderError({
      code: "unknown",
      retryable: false,
      userMessage: "TikTok didn't accept the request.",
      message: detail,
    }),
  media: (userMessage: string, detail?: string) =>
    new ProviderError({ code: "invalid_media", retryable: false, userMessage, message: detail }),
};

/** What's wrong, from TikTok's error code or a failed post's fail_reason. */
export function tiktokProblem(code: string, detail: string, status = 400): ProviderError {
  switch (code) {
    case "access_token_invalid":
    case "invalid_token":
    case "auth_removed":
    case "token_not_authorized_for_specified_scope":
      return err.tokenExpired(detail);
    case "scope_not_authorized":
    case "scope_permission_missed":
      return err.noPermission(detail);
    case "rate_limit_exceeded":
      return err.rateLimited(detail);
    case "spam_risk_too_many_posts":
    case "spam_risk_too_many_pending_share":
      return err.tooManyPosts(detail);
    case "spam_risk_user_banned_from_posting":
    case "spam_risk":
    case "spam_risk_text":
      return new ProviderError({
        code: "unsupported",
        retryable: false,
        userMessage:
          "TikTok won't let this account post right now (it flagged the account or the caption). Check the account in the TikTok app.",
        message: detail,
      });
    case "reached_active_user_cap":
      return new ProviderError({
        code: "unsupported",
        retryable: false,
        userMessage:
          "The TikTok app has reached its daily limit of posting users. Until TikTok audits it, only a few accounts can post per day.",
        message: detail,
      });
    case "unaudited_client_can_only_post_to_private_accounts":
      return new ProviderError({
        code: "unsupported",
        retryable: false,
        userMessage:
          "Until TikTok audits the app, it can only post to private TikTok accounts. Make the account private in the TikTok app, or finish the audit (see docs/setup-tiktok-youtube.md).",
        message: detail,
      });
    case "file_format_check_failed":
      return err.media(
        "TikTok couldn't read the video file. Export it as MP4 (H.264 video, AAC audio) and add it again.",
        detail,
      );
    case "duration_check_failed":
      return err.media(
        "TikTok rejected the video's length for this account. Make it shorter and add it again.",
        detail,
      );
    case "frame_rate_check_failed":
      return err.media("TikTok rejected the video's frame rate. Export it at 23–60 fps.", detail);
    case "picture_size_check_failed":
      return err.media(
        "TikTok rejected the video's size. Export it at 1080 × 1920 (at least 360 px each side).",
        detail,
      );
    case "video_pull_failed":
    case "internal":
    case "internal_error":
      return err.network(detail);
    case "publish_cancelled":
      return new ProviderError({
        code: "unknown",
        retryable: true,
        userMessage: "TikTok cancelled the post. Broadcast will upload it again.",
        message: detail,
      });
  }
  if (status === 401) return err.tokenExpired(detail);
  if (status === 429) return err.rateLimited(detail);
  if (status >= 500) return err.network(detail);
  return err.rejected(detail);
}

/**
 * JSON.parse that keeps TikTok's 64-bit ids exact (`publicaly_available_post_id` and video `id`
 * come as bare numbers beyond 2^53).
 */
export function parseTikTokJson(text: string): unknown {
  return JSON.parse(
    text.replace(/("id"\s*:\s*)(-?\d{10,})(?=\s*[,}\]])/g, '$1"$2"').replace(
      /("publicaly_available_post_id"\s*:\s*\[)([^\]]*)\]/g,
      (_m, head: string, inner: string) =>
        `${head}${inner
          .split(",")
          .map((v) => (/^\s*-?\d+\s*$/.test(v) ? `"${v.trim()}"` : v))
          .join(",")}]`,
    ),
  );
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

/** The caption as TikTok's title (TikTok calls the caption `title`; up to 2200 characters). */
export function tiktokTitle(caption: string): string {
  return clip(caption.trim(), TITLE_MAX);
}

/** How a file of `size` bytes is split: TikTok's rules for FILE_UPLOAD. */
export function tiktokChunks(size: number): { chunkSize: number; count: number } {
  if (size <= SINGLE_CHUNK_MAX) return { chunkSize: size, count: 1 };
  // The last chunk takes the remainder (TikTok allows it to be bigger than the others).
  return { chunkSize: CHUNK_SIZE, count: Math.floor(size / CHUNK_SIZE) };
}

export function createTikTokProvider(deps: TikTokProviderDeps): SocialProvider {
  const { config } = deps;
  // Looked up per call, so a test server that patches fetch later still sees the requests.
  const doFetch: typeof fetch = (input, init) => (deps.fetch ?? fetch)(input, init);
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;

  async function call<T>(
    path: string,
    init: { method: "GET" | "POST"; token?: string; json?: unknown; form?: URLSearchParams },
    label: string,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (init.token) headers.Authorization = `Bearer ${init.token}`;
    let body: string | undefined;
    if (init.json !== undefined) {
      headers["Content-Type"] = "application/json; charset=UTF-8";
      body = JSON.stringify(init.json);
    } else if (init.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = init.form.toString();
    }
    let res: Response;
    try {
      res = await doFetch(`${TIKTOK_API}${path}`, {
        method: init.method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw err.network(`TikTok ${label}: no answer`);
    }
    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? parseTikTokJson(text) : {};
    } catch {
      if (!res.ok) throw tiktokProblem("", `TikTok ${label} ${res.status}`, res.status);
      throw err.rejected(`TikTok ${label}: unreadable answer`);
    }
    return check(parsed, res.status, label) as T;
  }

  function check(parsed: unknown, status: number, label: string): unknown {
    const p = (parsed ?? {}) as {
      data?: unknown;
      error?: string | { code?: string; message?: string };
      error_description?: string;
    };
    // The OAuth endpoints answer { error: "invalid_grant", error_description } instead.
    if (typeof p.error === "string") {
      const code = p.error;
      const detail = `TikTok ${label} ${status}: ${code} ${p.error_description ?? ""}`.trim();
      if (code === "invalid_grant") throw err.tokenExpired(detail);
      throw tiktokProblem(code, detail, status);
    }
    const code = p.error?.code;
    if ((code && code !== "ok") || status >= 400) {
      throw tiktokProblem(
        code ?? "",
        `TikTok ${label} ${status}: ${code ?? "error"} ${p.error?.message ?? ""}`.trim(),
        status,
      );
    }
    return p.data ?? parsed;
  }

  function tokenSet(raw: Record<string, unknown>, label: string): TokenSet {
    const accessToken = asString(raw.access_token);
    const openId = asString(raw.open_id);
    if (!accessToken || !openId) throw err.rejected(`TikTok ${label}: no token in the answer`);
    const now = deps.now().getTime();
    const accessSeconds = asCount(raw.expires_in) ?? 86_400;
    const refreshSeconds = asCount(raw.refresh_expires_in) ?? 365 * 86_400;
    return {
      accessToken,
      refreshToken: asString(raw.refresh_token),
      accessExpiresAt: new Date(now + accessSeconds * 1000),
      expiresAt: new Date(now + refreshSeconds * 1000),
      platformUserId: openId,
      scopes: (asString(raw.scope) ?? "")
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }

  async function userInfo(
    account: ProviderAccount,
    fields: string,
  ): Promise<Record<string, unknown>> {
    const data = await call<{ user?: Record<string, unknown> }>(
      `/v2/user/info/?fields=${fields}`,
      { method: "GET", token: account.accessToken },
      "user info",
    );
    return data.user ?? {};
  }

  interface CreatorInfo {
    privacy_level_options?: string[];
    max_video_post_duration_sec?: number;
    creator_username?: string;
  }

  async function creatorInfo(account: ProviderAccount): Promise<CreatorInfo> {
    return call<CreatorInfo>(
      "/v2/post/publish/creator_info/query/",
      { method: "POST", token: account.accessToken, json: {} },
      "creator info",
    );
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

  async function upload(uploadUrl: string, bytes: Uint8Array, chunkSize: number, count: number) {
    for (let i = 0; i < count; i += 1) {
      const start = i * chunkSize;
      const end = i === count - 1 ? bytes.length : start + chunkSize;
      let res: Response;
      try {
        res = await doFetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "video/mp4",
            "Content-Range": `bytes ${start}-${end - 1}/${bytes.length}`,
          },
          body: bytes.slice(start, end),
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        });
      } catch {
        throw err.network("TikTok upload: no answer");
      }
      if (res.status >= 400) {
        throw res.status >= 500
          ? err.network(`TikTok upload ${res.status}`)
          : err.rejected(`TikTok upload ${res.status}`);
      }
    }
  }

  async function postStatus(account: ProviderAccount, publishId: string) {
    return call<{
      status?: string;
      fail_reason?: string;
      publicaly_available_post_id?: string[];
    }>(
      "/v2/post/publish/status/fetch/",
      { method: "POST", token: account.accessToken, json: { publish_id: publishId } },
      "post status",
    );
  }

  return {
    platform: "tiktok",

    authorizeUrl({ state, redirectUri }) {
      const url = new URL(TIKTOK_AUTHORIZE_URL);
      url.searchParams.set("client_key", config.clientKey);
      url.searchParams.set("scope", TIKTOK_SCOPES.join(","));
      url.searchParams.set("response_type", "code");
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("state", state);
      return url.toString();
    },

    async exchangeCode({ code, redirectUri }) {
      const raw = await call<Record<string, unknown>>(
        "/v2/oauth/token/",
        {
          method: "POST",
          form: new URLSearchParams({
            client_key: config.clientKey,
            client_secret: config.clientSecret,
            code,
            grant_type: "authorization_code",
            redirect_uri: redirectUri,
          }),
        },
        "token",
      );
      return tokenSet(raw, "token");
    },

    async refreshToken(account) {
      if (!account.refreshToken) throw err.tokenExpired("TikTok refresh: no refresh token stored");
      const raw = await call<Record<string, unknown>>(
        "/v2/oauth/token/",
        {
          method: "POST",
          form: new URLSearchParams({
            client_key: config.clientKey,
            client_secret: config.clientSecret,
            grant_type: "refresh_token",
            refresh_token: account.refreshToken,
          }),
        },
        "refresh",
      );
      return tokenSet(raw, "refresh");
    },

    async getProfile(account): Promise<Profile> {
      const user = await userInfo(
        account,
        "open_id,username,display_name,avatar_url,follower_count,profile_deep_link",
      );
      const openId = asString(user.open_id) ?? account.platformUserId ?? "";
      const handle = asString(user.username) ?? asString(user.display_name) ?? "tiktok";
      return {
        platformUserId: openId,
        handle,
        profileUrl: asString(user.username)
          ? `https://www.tiktok.com/@${handle}`
          : (asString(user.profile_deep_link) ?? "https://www.tiktok.com"),
        followers: asCount(user.follower_count) ?? 0,
        pictureUrl: asString(user.avatar_url),
      };
    },

    async getPublishingQuota(account): Promise<PublishingQuota> {
      // creator_info answers spam_risk_too_many_posts once the day's limit is reached (thrown as
      // quota_exhausted); otherwise TikTok doesn't say how many are left.
      await creatorInfo(account);
      return { used: 0, limit: TIKTOK_DAILY_POSTS, windowHours: 24 };
    },

    async createReelContainer(account, input) {
      const creator = await creatorInfo(account);
      const options = creator.privacy_level_options ?? [];
      // Public when TikTok allows it; an unaudited app only gets SELF_ONLY ("Only me").
      const privacy = options.includes("PUBLIC_TO_EVERYONE")
        ? "PUBLIC_TO_EVERYONE"
        : (options[0] ?? "SELF_ONLY");
      const bytes = await download(input.videoUrl);
      if (bytes.length === 0) throw err.network("The video file is empty");
      const { chunkSize, count } = tiktokChunks(bytes.length);
      const init = await call<{ publish_id?: string; upload_url?: string }>(
        "/v2/post/publish/video/init/",
        {
          method: "POST",
          token: account.accessToken,
          json: {
            post_info: {
              title: tiktokTitle(input.caption),
              privacy_level: privacy,
              disable_comment: false,
              disable_duet: false,
              disable_stitch: false,
              is_aigc: input.isAiGenerated ?? false,
              brand_content_toggle: false,
              brand_organic_toggle: false,
            },
            source_info: {
              source: "FILE_UPLOAD",
              video_size: bytes.length,
              chunk_size: chunkSize,
              total_chunk_count: count,
            },
          },
        },
        "post init",
      );
      if (!init.publish_id || !init.upload_url) {
        throw err.rejected("TikTok post init: no publish_id or upload_url");
      }
      await upload(init.upload_url, bytes, chunkSize, count);
      return { containerId: init.publish_id };
    },

    async getContainerStatus(account, containerId): Promise<ContainerStatus> {
      try {
        const s = await postStatus(account, containerId);
        switch (s.status) {
          case "PUBLISH_COMPLETE":
          case "SEND_TO_USER_INBOX":
            return { state: "published" };
          case "FAILED":
            return {
              state: "error",
              error: tiktokProblem(
                s.fail_reason ?? "",
                `TikTok post failed: ${s.fail_reason ?? "?"}`,
              ),
            };
          default:
            return { state: "in_progress" };
        }
      } catch (e) {
        if (e instanceof ProviderError && e.code === "token_expired") throw e;
        if (e instanceof ProviderError && !e.retryable && e.code === "unknown") {
          return { state: "error", error: e };
        }
        throw e;
      }
    },

    async publishContainer(account, containerId): Promise<PublishedMedia> {
      // TikTok publishes by itself; this only reads where the post is.
      const s = await postStatus(account, containerId);
      if (s.status === "FAILED") {
        throw tiktokProblem(s.fail_reason ?? "", `TikTok post failed: ${s.fail_reason ?? "?"}`);
      }
      if (s.status !== "PUBLISH_COMPLETE" && s.status !== "SEND_TO_USER_INBOX") {
        throw new ProviderError({
          code: "not_ready",
          retryable: true,
          userMessage: "TikTok is still processing the video. Broadcast will check again shortly.",
        });
      }
      const postId = s.publicaly_available_post_id?.[0] ?? null;
      if (!postId) return { mediaId: null, permalink: null };
      let username: string | null = null;
      try {
        username = asString((await userInfo(account, "username")).username);
      } catch {
        // The link is a nicety; the post is live either way.
      }
      return {
        mediaId: postId,
        permalink: username
          ? `https://www.tiktok.com/@${username}/video/${postId}`
          : `https://www.tiktok.com/video/${postId}`,
      };
    },

    async getMediaInsights(account, mediaId): Promise<MediaInsights> {
      const data = await call<{ videos?: Record<string, unknown>[] }>(
        "/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count",
        {
          method: "POST",
          token: account.accessToken,
          json: { filters: { video_ids: [mediaId] } },
        },
        "video query",
      );
      const video = data.videos?.find((v) => asString(v.id) === mediaId) ?? data.videos?.[0];
      if (!video) {
        throw new ProviderError({
          code: "not_found",
          retryable: false,
          userMessage: "TikTok no longer has this post, so it has no stats.",
        });
      }
      return {
        views: asCount(video.view_count),
        reach: null,
        likes: asCount(video.like_count),
        comments: asCount(video.comment_count),
        shares: asCount(video.share_count),
        saves: null,
      };
    },

    async getFollowerCount(account) {
      const user = await userInfo(account, "follower_count");
      return asCount(user.follower_count) ?? 0;
    },
  };
}
