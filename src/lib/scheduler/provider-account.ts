import { credentialContext, encryptToken, hasTokenKey, tokenKeyFromEnv } from "@/lib/crypto/tokens";
import { loadCredential } from "@/lib/db/credentials";
import { createDbFakeStore } from "@/lib/providers/fake-store";
import {
  ProviderError,
  providerFor,
  type ProviderAccount,
  type ProviderPlatform,
  type TokenSet,
} from "@/lib/providers";
import type { Db } from "./types";

/**
 * The provider account for a scheduler call, shared by the steps (publish, stats, refresh): the
 * decrypted token, read once per account per tick; none for the fake provider.
 * Throws MISSING_TOKEN (an auth error: the account needs reconnecting) when no token is stored or
 * the deployment has no TOKEN_ENC_KEY, and TokenDecryptError when the stored one can't be opened.
 *
 * TikTok and YouTube access tokens last a day and an hour (ADR 0010): when the stored one ends
 * within RENEW_AHEAD_MS, it is renewed with the refresh token first and the new tokens are stored
 * (encrypted). A refusal (access revoked) throws the provider's token_expired error, which flags
 * the account like any other auth error.
 */

/** Renew an access token that ends within this long. */
export const RENEW_AHEAD_MS = 5 * 60_000;

export interface TokenAccount {
  id: string;
  workspaceId: string;
  platform: ProviderPlatform;
  platformUserId: string | null;
}

export const MISSING_TOKEN = new ProviderError({
  code: "token_expired",
  retryable: false,
  userMessage: "Broadcast has no working access for this account. Reconnect it to resume posting.",
});

/** TOKEN_ENC_KEY from the deps when given (null: none), else from the environment. */
export function resolveTokenKey(fromDeps: Buffer | null | undefined): Buffer | null {
  if (fromDeps !== undefined) return fromDeps;
  return hasTokenKey() ? tokenKeyFromEnv() : null;
}

/** Asks the platform for a new access token (default: the account's provider, from the env). */
export type Renew = (platform: ProviderPlatform, account: ProviderAccount) => Promise<TokenSet>;

export interface TokenReaderOptions {
  renew?: Renew;
  /** Real time (token expiry is real, whatever the Sandbox clock says). */
  now?: () => Date;
}

export function createTokenReader(
  db: Db,
  tokenKey: Buffer | null,
  options: TokenReaderOptions = {},
) {
  const tokens = new Map<string, Promise<ProviderAccount | null>>();
  const now = options.now ?? (() => new Date());
  const renew: Renew =
    options.renew ??
    ((platform, account) =>
      providerFor({ platform }, { fakeStore: createDbFakeStore(db), now }).refreshToken(account));

  async function read(account: TokenAccount): Promise<ProviderAccount | null> {
    if (!tokenKey) return null;
    const base = { accountId: account.id, platformUserId: account.platformUserId };
    const cred = await loadCredential(db, account.workspaceId, account.id, tokenKey);
    if (!cred) return null;
    const current = { ...base, accessToken: cred.accessToken, refreshToken: cred.refreshToken };
    const ends = cred.accessExpiresAt?.getTime();
    if (!cred.refreshToken || ends === undefined || ends - now().getTime() > RENEW_AHEAD_MS) {
      return current;
    }
    const fresh = await renew(account.platform, current);
    const context = credentialContext(account.id);
    const refreshToken = fresh.refreshToken ?? cred.refreshToken;
    const { error } = await db
      .from("oauth_credentials")
      .update({
        access_token_enc: encryptToken(fresh.accessToken, tokenKey, context),
        refresh_token_enc: encryptToken(refreshToken, tokenKey, context),
        access_expires_at: fresh.accessExpiresAt?.toISOString() ?? null,
        // TikTok hands back a refresh token with a new expiry; Google's has none.
        ...(fresh.expiresAt ? { expires_at: fresh.expiresAt.toISOString() } : {}),
      })
      .eq("workspace_id", account.workspaceId)
      .eq("account_id", account.id);
    if (error) throw new Error(`Saving the renewed token failed: ${error.message}`);
    return { ...base, accessToken: fresh.accessToken, refreshToken };
  }

  return async (account: TokenAccount): Promise<ProviderAccount> => {
    if (account.platform === "fake") {
      return { accountId: account.id, platformUserId: account.platformUserId, accessToken: "" };
    }
    let token = tokens.get(account.id);
    if (!token) {
      token = read(account);
      tokens.set(account.id, token);
      // A failed read (network while renewing) is tried again by the next caller.
      token.catch(() => tokens.delete(account.id));
    }
    const resolved = await token;
    if (!resolved) throw MISSING_TOKEN;
    return resolved;
  };
}
