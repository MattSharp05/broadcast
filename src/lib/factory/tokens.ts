import "server-only";
import {
  FACTORY_TOKEN_TTL_MS,
  generateFactoryToken,
  hashFactoryToken,
} from "@/lib/auth/factory-tokens";
import { fail, type Db } from "@/lib/db/factory";
import { workspaceKindOf } from "@/lib/db/workspaces";

/** Mints a factory token for one production (only its hash is stored). */
export async function mintFactoryToken(
  ctx: { db: Db; workspaceId: string },
  productionId: string,
): Promise<string> {
  const token = generateFactoryToken(workspaceKindOf(ctx.workspaceId));
  const { error } = await ctx.db.from("factory_tokens").insert({
    workspace_id: ctx.workspaceId,
    production_id: productionId,
    token_hash: hashFactoryToken(token),
    // Real time, never the Sandbox clock: the session runs now.
    expires_at: new Date(Date.now() + FACTORY_TOKEN_TTL_MS).toISOString(),
  });
  if (error) fail("saving the session token", error);
  return token;
}

/** Mints a token for a routine's planner session (only its hash is stored). */
export async function mintRoutineToken(
  ctx: { db: Db; workspaceId: string },
  routineId: string,
): Promise<string> {
  const token = generateFactoryToken(workspaceKindOf(ctx.workspaceId));
  const { error } = await ctx.db.from("factory_tokens").insert({
    workspace_id: ctx.workspaceId,
    routine_id: routineId,
    token_hash: hashFactoryToken(token),
    expires_at: new Date(Date.now() + FACTORY_TOKEN_TTL_MS).toISOString(),
  });
  if (error) fail("saving the planner token", error);
  return token;
}

/**
 * Mints a token for the daily Insights readings session (ADR 0012): scoped to the workspace's
 * insights (`GET /api/insights/due`, `POST /api/insights/readings`), refused everywhere else.
 */
export async function mintInsightsToken(ctx: { db: Db; workspaceId: string }): Promise<string> {
  const token = generateFactoryToken(workspaceKindOf(ctx.workspaceId));
  const { error } = await ctx.db.from("factory_tokens").insert({
    workspace_id: ctx.workspaceId,
    insights: true,
    token_hash: hashFactoryToken(token),
    expires_at: new Date(Date.now() + FACTORY_TOKEN_TTL_MS).toISOString(),
  });
  if (error) fail("saving the readings token", error);
  return token;
}

/**
 * Mints a token for one brand set-up session (ADR 0011): scoped to `/api/brands/{id}/setup/*`,
 * refused by the factory, planner and readings APIs.
 */
export async function mintBrandToken(
  ctx: { db: Db; workspaceId: string },
  brandId: string,
): Promise<string> {
  const token = generateFactoryToken(workspaceKindOf(ctx.workspaceId));
  const { error } = await ctx.db.from("factory_tokens").insert({
    workspace_id: ctx.workspaceId,
    brand_id: brandId,
    token_hash: hashFactoryToken(token),
    expires_at: new Date(Date.now() + FACTORY_TOKEN_TTL_MS).toISOString(),
  });
  if (error) fail("saving the set-up token", error);
  return token;
}
