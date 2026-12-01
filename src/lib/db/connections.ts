import type { SupabaseClient } from "@supabase/supabase-js";
import { credentialContext, encryptToken } from "@/lib/crypto/tokens";
import type { ConnectionStatus } from "@/lib/domain/connect";
import type { Profile, ProviderPlatform, TokenSet } from "@/lib/providers/types";
import type { Database } from "./types";
import { WORKSPACE_IDS } from "./workspaces";

type Db = SupabaseClient<Database>;

/**
 * Connecting a social account (BC-9): the one-time OAuth state, and saving what the callback
 * learned. Every query is scoped by workspace_id.
 */

/** How long a connect attempt may take (matches oauth_states.expires_at's default). */
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what} failed: ${error.message}`);
}

/** True when the brand exists in the workspace. */
export async function brandExists(db: Db, workspaceId: string, brandId: string): Promise<boolean> {
  if (!isUuid(brandId)) return false;
  const { data, error } = await db
    .from("brands")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("id", brandId)
    .maybeSingle();
  if (error) fail("Reading the brand", error);
  return data !== null;
}

export interface ReconnectTarget {
  id: string;
  brandId: string;
  handle: string;
  platform: ProviderPlatform;
  platformUserId: string | null;
  /** Set for a linked TikTok or YouTube channel: the account it posts for (ADR 0010). */
  parentAccountId: string | null;
}

/** The account a Reconnect is for, or null when the workspace has no such account. */
export async function reconnectTarget(
  db: Db,
  workspaceId: string,
  accountId: string,
): Promise<ReconnectTarget | null> {
  if (!isUuid(accountId)) return null;
  const { data, error } = await db
    .from("social_accounts")
    .select("id, brand_id, handle, platform, platform_user_id, parent_account_id")
    .eq("workspace_id", workspaceId)
    .eq("id", accountId)
    .maybeSingle();
  if (error) fail("Reading the account", error);
  if (!data) return null;
  return {
    id: data.id,
    brandId: data.brand_id,
    handle: data.handle,
    platform: data.platform,
    platformUserId: data.platform_user_id,
    parentAccountId: data.parent_account_id,
  };
}

/** The platform user ids already connected in a workspace (to tell which shared account is new). */
export async function connectedUserIds(
  db: Db,
  workspaceId: string,
  platform: ProviderPlatform,
): Promise<Set<string>> {
  const { data, error } = await db
    .from("social_accounts")
    .select("platform_user_id")
    .eq("workspace_id", workspaceId)
    .eq("platform", platform)
    .not("platform_user_id", "is", null);
  if (error) fail("Reading the connected accounts", error);
  return new Set(data.map((r) => r.platform_user_id).filter((id): id is string => !!id));
}

/** Stores a new state for a connect attempt, and clears the workspace's expired ones. */
export async function createOAuthState(
  db: Db,
  input: {
    workspaceId: string;
    brandId: string;
    platform: ProviderPlatform;
    state: string;
    now: Date;
    /** Reconnecting this account (its drawer's Reconnect): only the same platform user is accepted. */
    accountId?: string | null;
    /** Linking a new TikTok or YouTube channel to this account (ADR 0010). */
    parentAccountId?: string | null;
  },
): Promise<void> {
  const cleared = await db
    .from("oauth_states")
    .delete()
    .eq("workspace_id", input.workspaceId)
    .lt("expires_at", input.now.toISOString());
  if (cleared.error) fail("Clearing expired connect attempts", cleared.error);

  const { error } = await db.from("oauth_states").insert({
    state: input.state,
    workspace_id: input.workspaceId,
    brand_id: input.brandId,
    platform: input.platform,
    account_id: input.accountId ?? null,
    parent_account_id: input.parentAccountId ?? null,
    expires_at: new Date(input.now.getTime() + OAUTH_STATE_TTL_MS).toISOString(),
  });
  if (error) fail("Saving the connect attempt", error);
}

export interface ConsumedState {
  workspaceId: string;
  brandId: string;
  platform: ProviderPlatform;
  /** The account being reconnected, when the attempt started from its Reconnect button. */
  accountId: string | null;
  /** The account a new TikTok or YouTube channel links to. */
  parentAccountId: string | null;
  expired: boolean;
}

/**
 * Deletes the state and returns what it was for, including its workspace: each state works once.
 * Null when there is no such state (unknown or already used). Looked up by the state alone (its
 * primary key; random, and bound to the browser by a cookie), because the attempt, not the
 * dashboard's current workspace, says which workspace it is for. RLS still applies.
 */
export async function consumeOAuthState(
  db: Db,
  state: string,
  now: Date,
): Promise<ConsumedState | null> {
  if (!state) return null;
  const { data, error } = await db
    .from("oauth_states")
    .delete()
    .in("workspace_id", Object.values(WORKSPACE_IDS))
    .eq("state", state)
    .select("workspace_id, brand_id, platform, account_id, parent_account_id, expires_at");
  if (error) fail("Reading the connect attempt", error);
  const row = data[0];
  if (!row) return null;
  return {
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
    platform: row.platform,
    accountId: row.account_id,
    parentAccountId: row.parent_account_id,
    expired: new Date(row.expires_at).getTime() <= now.getTime(),
  };
}

export interface SaveConnectionInput {
  workspaceId: string;
  /** The brand a new account joins (a reconnected account keeps its brand). */
  brandId: string;
  platform: ProviderPlatform;
  profile: Profile;
  tokens: TokenSet;
  status: ConnectionStatus;
  /** TOKEN_ENC_KEY (32 bytes). */
  key: Buffer;
  now: Date;
  /** A TikTok or YouTube channel: the account it links to (ADR 0010). */
  parentAccountId?: string | null;
}

/** The platform account is already linked to a different Broadcast account. */
export class ChannelTakenError extends Error {}

export interface SavedConnection {
  accountId: string;
  /** False when an existing account (same platform user) was updated. */
  created: boolean;
}

/**
 * Creates or updates the social account for the connected platform user, and stores its token
 * encrypted (ADR 0004). Needs the service-role client: oauth_credentials and fake_accounts have
 * no browser access.
 *
 * - One account per (workspace, platform, platform user): reconnecting updates it, never adds a
 *   second one.
 * - The status only changes once the token is stored: a new account starts as not_connected, so
 *   a failure halfway never leaves a "ready" account without a token.
 */
export async function saveConnection(
  admin: Db,
  input: SaveConnectionInput,
): Promise<SavedConnection> {
  const ws = input.workspaceId;
  const platformUserId = input.profile.platformUserId;
  if (input.platform === "fake" && ws !== WORKSPACE_IDS.sandbox) {
    throw new Error("Fake accounts belong in the Sandbox workspace.");
  }

  const findExisting = async () => {
    const { data, error } = await admin
      .from("social_accounts")
      .select("id, parent_account_id")
      .eq("workspace_id", ws)
      .eq("platform", input.platform)
      .eq("platform_user_id", platformUserId)
      .maybeSingle();
    if (error) fail("Looking up the account", error);
    if (data && (data.parent_account_id ?? null) !== (input.parentAccountId ?? null)) {
      throw new ChannelTakenError("That platform account belongs to another Broadcast account.");
    }
    return data?.id ?? null;
  };

  let accountId = await findExisting();
  let created = false;
  if (!accountId) {
    const inserted = await admin
      .from("social_accounts")
      .insert({
        workspace_id: ws,
        brand_id: input.brandId,
        platform: input.platform,
        platform_user_id: platformUserId,
        parent_account_id: input.parentAccountId ?? null,
        handle: input.profile.handle,
        profile_url: input.profile.profileUrl,
        followers: input.profile.followers,
        status: "not_connected",
      })
      .select("id")
      .single();
    if (inserted.error) {
      // Another request connected the same user a moment ago (unique index): use that account.
      if (inserted.error.code !== "23505") fail("Creating the account", inserted.error);
      accountId = await findExisting();
      if (!accountId) fail("Creating the account", inserted.error);
    } else {
      accountId = inserted.data.id;
      created = true;
    }
  }

  const creds = await admin.from("oauth_credentials").upsert(
    {
      account_id: accountId,
      workspace_id: ws,
      access_token_enc: encryptToken(
        input.tokens.accessToken,
        input.key,
        credentialContext(accountId),
      ),
      refresh_token_enc: input.tokens.refreshToken
        ? encryptToken(input.tokens.refreshToken, input.key, credentialContext(accountId))
        : null,
      expires_at: input.tokens.expiresAt?.toISOString() ?? null,
      access_expires_at: input.tokens.accessExpiresAt?.toISOString() ?? null,
      scopes: [...input.tokens.scopes],
      last_refreshed_at: input.now.toISOString(),
      // A new token starts the refresh schedule afresh (no wait or lease left from the old one).
      refresh_retry_at: null,
      refresh_claimed_until: null,
      refresh_claim_token: null,
    },
    { onConflict: "account_id" },
  );
  if (creds.error) fail("Storing the token", creds.error);

  if (input.platform === "fake") {
    // The fake provider's per-account settings (defaults: everything works).
    const fake = await admin
      .from("fake_accounts")
      .upsert(
        { account_id: accountId, workspace_id: ws },
        { onConflict: "account_id", ignoreDuplicates: true },
      );
    if (fake.error) fail("Setting up the Sandbox account", fake.error);
  }

  const updated = await admin
    .from("social_accounts")
    .update({
      handle: input.profile.handle,
      profile_url: input.profile.profileUrl,
      followers: input.profile.followers,
      status: input.status.status,
      status_reason: input.status.reason,
    })
    .eq("workspace_id", ws)
    .eq("id", accountId);
  if (updated.error) fail("Updating the account", updated.error);

  const log = await admin.from("job_log").insert({
    workspace_id: ws,
    kind: "connect",
    account_id: accountId,
    ok: input.status.status === "ready",
    message:
      input.status.status === "ready"
        ? `Connected @${input.profile.handle}.`
        : `Connected @${input.profile.handle}; needs attention: ${input.status.reason ?? ""}`,
    at: input.now.toISOString(),
  });
  if (log.error) fail("Writing the activity log", log.error);

  return { accountId, created };
}

export interface ChannelParent {
  id: string;
  brandId: string;
  /** The parent's own channel for the platform being linked, if it has one already. */
  existingChannelId: string | null;
}

/**
 * The account a new TikTok or YouTube channel would link to (ADR 0010): it must be in the
 * workspace and not be a channel itself. Null otherwise.
 */
export async function channelParent(
  db: Db,
  workspaceId: string,
  accountId: string,
  platform: ProviderPlatform,
): Promise<ChannelParent | null> {
  if (!isUuid(accountId)) return null;
  const { data, error } = await db
    .from("social_accounts")
    .select("id, brand_id, parent_account_id")
    .eq("workspace_id", workspaceId)
    .eq("id", accountId)
    .maybeSingle();
  if (error) fail("Reading the account", error);
  if (!data || data.parent_account_id) return null;
  const child = await db
    .from("social_accounts")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("parent_account_id", accountId)
    .eq("platform", platform)
    .maybeSingle();
  if (child.error) fail("Reading the account's channels", child.error);
  return { id: data.id, brandId: data.brand_id, existingChannelId: child.data?.id ?? null };
}
