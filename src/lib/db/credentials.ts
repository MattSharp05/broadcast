import type { SupabaseClient } from "@supabase/supabase-js";
import { credentialContext, decryptToken } from "@/lib/crypto/tokens";

export { TokenDecryptError } from "@/lib/crypto/tokens";
import type { Database } from "./types";

export interface StoredCredential {
  accessToken: string;
  /** TikTok and YouTube: the token that renews the access token. */
  refreshToken: string | null;
  /** When the access token runs out, for platforms that renew it on use. */
  accessExpiresAt: Date | null;
}

/**
 * An account's decrypted tokens (ADR 0004), for the scheduler's provider calls. Needs the
 * service-role client (oauth_credentials has no browser access). Null when the account has no
 * stored token (it needs reconnecting). Throws TokenDecryptError when a stored token can't be
 * decrypted: most likely TOKEN_ENC_KEY changed, a server problem rather than the account's.
 */
export async function loadCredential(
  admin: SupabaseClient<Database>,
  workspaceId: string,
  accountId: string,
  key: Buffer,
): Promise<StoredCredential | null> {
  const { data, error } = await admin
    .from("oauth_credentials")
    .select("access_token_enc, refresh_token_enc, access_expires_at")
    .eq("workspace_id", workspaceId)
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) throw new Error(`Reading the account's token failed: ${error.message}`);
  if (!data) return null;
  const context = credentialContext(accountId);
  return {
    accessToken: decryptToken(data.access_token_enc, key, context),
    refreshToken: data.refresh_token_enc
      ? decryptToken(data.refresh_token_enc, key, context)
      : null,
    accessExpiresAt: data.access_expires_at ? new Date(data.access_expires_at) : null,
  };
}

/** Just the access token (see loadCredential). */
export async function loadAccessToken(
  admin: SupabaseClient<Database>,
  workspaceId: string,
  accountId: string,
  key: Buffer,
): Promise<string | null> {
  return (await loadCredential(admin, workspaceId, accountId, key))?.accessToken ?? null;
}
