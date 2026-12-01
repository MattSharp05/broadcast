/**
 * The one interface every social platform is reached through (docs/TDD.md → Architecture).
 * Implementations: `fake` (Sandbox, scenarios, e2e), `instagram` (BC-9), and `tiktok` and
 * `youtube` (linked channels, ADR 0010). Nothing outside src/lib/providers calls a platform API.
 */

export type ProviderPlatform = "instagram" | "tiktok" | "youtube" | "fake";

/** The account a call acts for. `accessToken` is the decrypted token (server only). */
export interface ProviderAccount {
  accountId: string;
  platformUserId: string | null;
  accessToken: string;
  /** The decrypted refresh token, for platforms that have one (TikTok, YouTube). */
  refreshToken?: string | null;
}

export interface TokenSet {
  accessToken: string;
  /**
   * When access ends unless the person reconnects: the token's own expiry (Instagram), the
   * refresh token's (TikTok), or null when it doesn't expire on a schedule (Google).
   */
  expiresAt: Date | null;
  /** Platforms with short-lived access tokens: the refresh token that renews them. */
  refreshToken?: string | null;
  /** When the access token itself runs out (TikTok 24 h, Google 1 h); renewed on use. */
  accessExpiresAt?: Date | null;
  platformUserId: string;
  scopes: readonly string[];
  /**
   * Instagram (Facebook Login for Business): every Instagram professional account the person
   * shared, each with the permissions granted for it. One login can share several accounts, so the
   * connect callback picks one (src/lib/domain/connect.ts → chooseAccount). Absent for platforms
   * where one login is one account (`platformUserId` and `scopes` then apply).
   */
  accounts?: readonly SharedAccount[];
}

/** An account a login shared, with the permissions granted for that account. */
export interface SharedAccount {
  platformUserId: string;
  scopes: readonly string[];
}

export interface Profile {
  platformUserId: string;
  handle: string;
  profileUrl: string;
  followers: number;
  /** Instagram's account_type (BUSINESS, MEDIA_CREATOR, PERSONAL…), when the platform says. */
  accountType?: string | null;
  /** Profile picture URL, when the platform gives one. */
  pictureUrl?: string | null;
}

export interface PublishingQuota {
  /** API-published posts in the last `windowHours`. */
  used: number;
  limit: number;
  windowHours: number;
}

/**
 * Where an uploaded container is: still processing, ready to publish, already published (a
 * publish call went through, even if its answer was lost), or failed/expired.
 */
export type ContainerStatus =
  | { state: "in_progress" }
  | { state: "finished" }
  | { state: "published" }
  | { state: "error"; error: ProviderError };

/**
 * The published post. Both fields are null only when a container turned out to be published
 * already (a lost answer) and the post couldn't be found among the account's recent media: it is
 * live, but Broadcast doesn't know its link.
 */
export interface PublishedMedia {
  mediaId: string | null;
  permalink: string | null;
}

/** What a post was uploaded with, so an already-published container can be matched to its post. */
export interface PublishHint {
  caption: string;
  /** When the container was created (the post is no older than this). */
  containerCreatedAt: Date | null;
}

/**
 * A post's lifetime numbers as they are now. null: the platform doesn't report that metric for
 * this post (e.g. a media type without it); the dashboard shows "—".
 */
export interface MediaInsights {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

export interface SocialProvider {
  readonly platform: ProviderPlatform;
  /** Where to send the browser to grant access. */
  authorizeUrl(input: { state: string; redirectUri: string }): string;
  exchangeCode(input: { code: string; redirectUri: string }): Promise<TokenSet>;
  /**
   * A new token for the account. Throws code `not_renewable` when the platform doesn't renew tokens
   * on its own (Instagram through Facebook Login): the account then has to be reconnected before
   * its token expires (src/lib/domain/health.ts → unrenewablePlan).
   */
  refreshToken(account: ProviderAccount): Promise<TokenSet>;
  getProfile(account: ProviderAccount): Promise<Profile>;
  getPublishingQuota(account: ProviderAccount): Promise<PublishingQuota>;
  createReelContainer(
    account: ProviderAccount,
    input: {
      videoUrl: string;
      caption: string;
      isAiGenerated?: boolean;
      /** The Reel's cover image (a URL the platform fetches); the platform picks a frame when absent. */
      coverUrl?: string | null;
    },
  ): Promise<{ containerId: string }>;
  getContainerStatus(account: ProviderAccount, containerId: string): Promise<ContainerStatus>;
  /**
   * Publishing a container twice returns the first result: a container is never posted twice.
   * `hint` lets a platform find the post when its first publish answer was lost.
   */
  publishContainer(
    account: ProviderAccount,
    containerId: string,
    hint?: PublishHint,
  ): Promise<PublishedMedia>;
  getMediaInsights(account: ProviderAccount, mediaId: string): Promise<MediaInsights>;
  getFollowerCount(account: ProviderAccount): Promise<number>;
}

export type ProviderErrorCode =
  | "token_expired"
  | "quota_exhausted"
  | "invalid_media"
  | "network"
  | "not_ready"
  | "not_found"
  | "unsupported"
  /** The platform doesn't renew this token; only a reconnect gives a new one. */
  | "not_renewable"
  | "unknown";

/**
 * A failed provider call. `retryable` says whether trying again later can help (network, quota,
 * a container still processing); `userMessage` is what the dashboard shows: what went wrong and
 * how to fix it (docs/DESIGN.md → Copy).
 */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryable: boolean;
  readonly userMessage: string;

  constructor(input: {
    code: ProviderErrorCode;
    retryable: boolean;
    userMessage: string;
    message?: string;
  }) {
    super(input.message ?? input.userMessage);
    this.name = "ProviderError";
    this.code = input.code;
    this.retryable = input.retryable;
    this.userMessage = input.userMessage;
  }
}
