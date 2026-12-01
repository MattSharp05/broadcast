"use server";

import { createAdminSupabase } from "@/lib/db/admin";
import { isSignedInOwner } from "@/lib/db/auth";
import { currentWorkspaceKind } from "@/lib/db/workspace";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { REFRESH_ON_LOAD_AFTER_MS } from "@/lib/domain/tracking";
import { staleAccounts, syncAccounts } from "@/lib/scheduler/sync-videos";

/** How long one refresh may take (a page load waits for it in the background). */
const REFRESH_BUDGET_MS = 25_000;
/** "Refresh now" still leaves an account alone that was synced this recently. */
const FORCE_MIN_AGE_MS = 60_000;
const MAX_ACCOUNTS = 20;

export interface RefreshResult {
  /** Accounts whose videos were fetched. */
  synced: number;
  failed: number;
}

/**
 * Fetches the latest numbers for the dashboard's workspace: accounts older than 15 minutes when the
 * Tracking page loads, or (force, "Refresh now") older than a minute. Platform calls go through the
 * same sync the scheduler runs (src/lib/scheduler/sync-videos.ts).
 */
export async function refreshVideos(force: boolean): Promise<RefreshResult> {
  if (!(await isSignedInOwner())) return { synced: 0, failed: 0 };
  const db = createAdminSupabase();
  const workspaceId = WORKSPACE_IDS[await currentWorkspaceKind()];
  const realNow = () => new Date();
  const accounts = await staleAccounts(db, {
    staleMs: force ? FORCE_MIN_AGE_MS : REFRESH_ON_LOAD_AFTER_MS,
    realNow: realNow(),
    workspaceIds: [workspaceId],
    limit: MAX_ACCOUNTS,
  });
  const result = await syncAccounts(db, accounts, {
    deadline: Date.now() + REFRESH_BUDGET_MS,
    realNow,
  });
  return { synced: result.synced, failed: result.failed };
}
