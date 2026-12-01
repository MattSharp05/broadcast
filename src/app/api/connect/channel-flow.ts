import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { nowFor } from "@/lib/clock";
import { TokenKeyError, hasTokenKey, tokenKeyFromEnv } from "@/lib/crypto/tokens";
import { createAdminSupabase } from "@/lib/db/admin";
import { isSignedInOwner } from "@/lib/db/auth";
import {
  ChannelTakenError,
  channelParent,
  consumeOAuthState,
  createOAuthState,
  reconnectTarget,
  saveConnection,
} from "@/lib/db/connections";
import { resumeAccount } from "@/lib/db/health";
import { createServerSupabase } from "@/lib/db/server";
import { currentWorkspaceKind, loadWorkspace } from "@/lib/db/workspace";
import { workspaceKindOf } from "@/lib/db/workspaces";
import { connectionStatus, type ConnectErrorCode } from "@/lib/domain/connect";
import { ProviderError, providerFor } from "@/lib/providers";
import { createDbFakeStore } from "@/lib/providers/fake-store";
import { tiktokConfigFromEnv } from "@/lib/providers/tiktok";
import { youtubeConfigFromEnv } from "@/lib/providers/youtube";
import {
  STATE_COOKIE,
  connectOrigin,
  isCrossSite,
  redirectUriFor,
  sameState,
  setStateCookie,
  toDonePage,
  toSignIn,
} from "./shared";

/**
 * Linking a TikTok or YouTube channel to a Broadcast account (ADR 0010). The same two-step OAuth
 * flow as Instagram (state row + httpOnly cookie, one use, 10 minutes; tokens never reach the
 * browser), with two differences: the attempt names the account the channel posts for
 * (`?parent=<account id>`), or the channel being reconnected (`?account=<channel id>`), and the
 * tokens include a refresh token, stored encrypted next to the access token.
 *
 * Channels are Live only: the Sandbox's fake provider stands in for Instagram, and scenarios seed
 * fake channels directly.
 */

export type ChannelPlatform = "tiktok" | "youtube";

function configured(platform: ChannelPlatform): boolean {
  return platform === "tiktok" ? tiktokConfigFromEnv() !== null : youtubeConfigFromEnv() !== null;
}

const NOT_CONFIGURED: Record<ChannelPlatform, ConnectErrorCode> = {
  tiktok: "tiktok_not_configured",
  youtube: "youtube_not_configured",
};

/** GET /api/connect/{tiktok,youtube}/start?parent=<account id> | ?account=<channel id>. */
export async function startChannelConnect(
  request: NextRequest,
  platform: ChannelPlatform,
): Promise<NextResponse> {
  if (!(await isSignedInOwner())) return toSignIn(request);
  if (isCrossSite(request)) {
    return toDonePage(request, { error: "cross_site" }, { keepCookie: true });
  }
  const kind = await currentWorkspaceKind();
  if (kind === "sandbox") return toDonePage(request, { error: "sandbox_channel" });
  if (!configured(platform)) return toDonePage(request, { error: NOT_CONFIGURED[platform] });
  if (!hasTokenKey()) return toDonePage(request, { error: "no_key" });

  // Start on the site the platform will come back to, so the state cookie is there.
  const origin = connectOrigin(request, platform);
  if (origin !== request.nextUrl.origin) {
    const here = new URL(request.nextUrl.pathname + request.nextUrl.search, origin);
    return NextResponse.redirect(here, 303);
  }

  try {
    const db = await createServerSupabase();
    const workspace = await loadWorkspace(db, kind);
    const params = request.nextUrl.searchParams;
    let brandId: string;
    let accountId: string | null = null;
    let parentAccountId: string | null = null;
    const accountParam = params.get("account");
    if (accountParam !== null) {
      const target = await reconnectTarget(db, workspace.id, accountParam);
      if (target?.platform !== platform || !target.parentAccountId) {
        return toDonePage(request, { error: "account" });
      }
      brandId = target.brandId;
      accountId = target.id;
      parentAccountId = target.parentAccountId;
    } else {
      const parent = await channelParent(db, workspace.id, params.get("parent") ?? "", platform);
      if (!parent) return toDonePage(request, { error: "account" });
      if (parent.existingChannelId) return toDonePage(request, { error: "channel_exists" });
      brandId = parent.brandId;
      parentAccountId = parent.id;
    }

    const state = randomBytes(32).toString("base64url");
    await createOAuthState(db, {
      workspaceId: workspace.id,
      brandId,
      platform,
      state,
      now: new Date(),
      accountId,
      parentAccountId,
    });
    const provider = providerFor(
      { platform },
      { fakeStore: createDbFakeStore(createAdminSupabase()), now: () => nowFor(workspace) },
    );
    const res = NextResponse.redirect(
      provider.authorizeUrl({ state, redirectUri: redirectUriFor(request, platform) }),
      303,
    );
    setStateCookie(res, request, state);
    return res;
  } catch (e) {
    console.error(`Connect ${platform} start failed:`, e instanceof Error ? e.message : e);
    return toDonePage(request, { error: "failed" });
  }
}

/** GET /api/connect/{tiktok,youtube}/callback?code=…&state=… (or ?error=…). */
export async function finishChannelConnect(
  request: NextRequest,
  platform: ChannelPlatform,
): Promise<NextResponse> {
  if (!(await isSignedInOwner())) return toSignIn(request);
  const params = request.nextUrl.searchParams;
  const state = params.get("state") ?? "";
  const cookieState = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!sameState(state, cookieState)) {
    return toDonePage(request, { error: "invalid_state" }, { keepCookie: true });
  }

  try {
    const db = await createServerSupabase();
    const attempt = await consumeOAuthState(db, state, new Date());
    if (attempt?.platform !== platform) {
      return toDonePage(request, { error: "invalid_state" });
    }
    if (attempt.expired) return toDonePage(request, { error: "expired" });
    const workspace = await loadWorkspace(db, workspaceKindOf(attempt.workspaceId));

    const code = params.get("code");
    const providerError = params.get("error");
    if (providerError || !code) {
      if (providerError === "access_denied") return toDonePage(request, { error: "denied" });
      console.error(
        `Connect: ${platform} returned an error: ${providerError ?? "no code"} (${params.get("error_description") ?? ""})`,
      );
      return toDonePage(request, { error: providerError ? "channel_provider" : "denied" });
    }

    let key: Buffer;
    try {
      key = tokenKeyFromEnv();
    } catch (e) {
      if (e instanceof TokenKeyError) return toDonePage(request, { error: "no_key" });
      throw e;
    }
    if (!configured(platform)) return toDonePage(request, { error: NOT_CONFIGURED[platform] });

    const admin = createAdminSupabase();
    const now = () => nowFor(workspace);
    const provider = providerFor({ platform }, { fakeStore: createDbFakeStore(admin), now });
    const target = attempt.accountId
      ? await reconnectTarget(admin, attempt.workspaceId, attempt.accountId)
      : null;
    if (attempt.accountId && !target) return toDonePage(request, { error: "account" });
    const parentAccountId = target?.parentAccountId ?? attempt.parentAccountId;
    if (!parentAccountId) return toDonePage(request, { error: "account" });

    let tokens, profile;
    try {
      tokens = await provider.exchangeCode({
        code,
        redirectUri: redirectUriFor(request, platform),
      });
      profile = await provider.getProfile({
        accountId: "",
        platformUserId: tokens.platformUserId || null,
        accessToken: tokens.accessToken,
      });
      tokens = { ...tokens, platformUserId: profile.platformUserId };
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      console.error(`Connect: ${platform} refused (${e.code}): ${e.message}`);
      const error: ConnectErrorCode =
        e.code === "network"
          ? "channel_network"
          : e.code === "quota_exhausted"
            ? "rate_limited"
            : e.code === "unsupported" && platform === "youtube"
              ? "no_youtube_channel"
              : "channel_provider";
      return toDonePage(request, { error });
    }

    if (target?.platformUserId && target.platformUserId !== profile.platformUserId) {
      return toDonePage(request, { error: "channel_wrong_account" });
    }

    const status = connectionStatus({ platform, grantedScopes: tokens.scopes });
    let saved;
    try {
      saved = await saveConnection(admin, {
        workspaceId: attempt.workspaceId,
        brandId: attempt.brandId,
        platform,
        profile,
        tokens,
        status,
        key,
        now: now(),
        parentAccountId,
      });
    } catch (e) {
      if (e instanceof ChannelTakenError) return toDonePage(request, { error: "channel_taken" });
      throw e;
    }
    if (!saved.created && status.status === "ready") {
      await resumeAccount(admin, {
        workspaceId: attempt.workspaceId,
        accountId: saved.accountId,
        timezone: workspace.timezone ?? "UTC",
        now: now(),
      });
    }
    return toDonePage(request, { account: saved.accountId });
  } catch (e) {
    console.error(`Connect ${platform} callback failed:`, e instanceof Error ? e.message : e);
    return toDonePage(request, { error: "failed" });
  }
}
