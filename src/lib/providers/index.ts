import { createFakeProvider, type FakeStore } from "./fake";
import {
  INSTAGRAM_NOT_CONFIGURED_MESSAGE,
  createInstagramProvider,
  type InstagramConfig,
} from "./instagram";
import {
  TIKTOK_NOT_CONFIGURED_MESSAGE,
  createTikTokProvider,
  tiktokConfigFromEnv,
  type TikTokConfig,
} from "./tiktok";
import { ProviderError, type ProviderPlatform, type SocialProvider } from "./types";
import {
  YOUTUBE_NOT_CONFIGURED_MESSAGE,
  createYouTubeProvider,
  youtubeConfigFromEnv,
  type YouTubeConfig,
} from "./youtube";

export * from "./types";

export interface ProviderDeps {
  /** State for the fake provider (createDbFakeStore with the service-role client). */
  fakeStore: FakeStore;
  /** The account's workspace clock (src/lib/clock.ts → nowFor). */
  now: () => Date;
  /** The Meta app (instagramConfigFromEnv); null or absent when IG_APP_ID/SECRET/IG_LOGIN_CONFIG_ID aren't all set. */
  instagram?: InstagramConfig | null;
  /** The TikTok app; read from the environment (TIKTOK_CLIENT_KEY/SECRET) when absent. */
  tiktok?: TikTokConfig | null;
  /** The Google OAuth client; read from the environment (GOOGLE_CLIENT_ID/SECRET) when absent. */
  youtube?: YouTubeConfig | null;
  /** Per-request timeout for platform calls (default 15 s); the tick passes what its budget allows. */
  timeoutMs?: number;
}

function notConfigured(userMessage: string): ProviderError {
  return new ProviderError({ code: "unsupported", retryable: false, userMessage });
}

/** The SocialProvider for an account's platform. Every platform call goes through this. */
export function providerFor(
  account: { platform: ProviderPlatform },
  deps: ProviderDeps,
): SocialProvider {
  switch (account.platform) {
    case "fake":
      return createFakeProvider({ store: deps.fakeStore, now: deps.now });
    case "instagram":
      if (!deps.instagram) throw notConfigured(INSTAGRAM_NOT_CONFIGURED_MESSAGE);
      return createInstagramProvider({
        config: deps.instagram,
        now: deps.now,
        timeoutMs: deps.timeoutMs,
      });
    case "tiktok": {
      const config = deps.tiktok === undefined ? tiktokConfigFromEnv() : deps.tiktok;
      if (!config) throw notConfigured(TIKTOK_NOT_CONFIGURED_MESSAGE);
      return createTikTokProvider({ config, now: deps.now, timeoutMs: deps.timeoutMs });
    }
    case "youtube": {
      const config = deps.youtube === undefined ? youtubeConfigFromEnv() : deps.youtube;
      if (!config) throw notConfigured(YOUTUBE_NOT_CONFIGURED_MESSAGE);
      return createYouTubeProvider({ config, now: deps.now, timeoutMs: deps.timeoutMs });
    }
  }
}

/**
 * The platforms this deployment can reach: the fake one always; a real one once its app is
 * configured and TOKEN_ENC_KEY is set (tokens can't be stored or read without it).
 */
export function configuredPlatforms(input: {
  instagram: InstagramConfig | null;
  tokenKey: Buffer | null;
  tiktok?: TikTokConfig | null;
  youtube?: YouTubeConfig | null;
}): ProviderPlatform[] {
  if (!input.tokenKey) return ["fake"];
  const tiktok = input.tiktok === undefined ? tiktokConfigFromEnv() : input.tiktok;
  const youtube = input.youtube === undefined ? youtubeConfigFromEnv() : input.youtube;
  return [
    "fake",
    ...(input.instagram ? (["instagram"] as const) : []),
    ...(tiktok ? (["tiktok"] as const) : []),
    ...(youtube ? (["youtube"] as const) : []),
  ];
}
