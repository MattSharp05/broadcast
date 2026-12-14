"use server";

import { revalidatePath } from "next/cache";
import {
  pickOption,
  redoStep,
  setupView,
  startSetup,
  type SetupStart,
  type SetupView,
} from "@/lib/brands/setup";
import { createAdminSupabase } from "@/lib/db/admin";
import { isSignedInOwner } from "@/lib/db/auth";
import { FactoryError } from "@/lib/db/factory";
import { currentWorkspace } from "@/lib/db/workspace";
import { isSetupStep } from "@/lib/domain/brand-setup";

/**
 * The guided set-up's actions on the brand page (ADR 0011, BC-50). Service role (tokens are
 * minted here), after checking the signed-in owner; every query is scoped by the workspace.
 * Each returns the set-up as it now stands, so the page shows it without a reload.
 */

export type SetupResult =
  { ok: true; view: SetupView; start: SetupStart | null } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function run(
  brandId: unknown,
  work: (
    ctx: { db: ReturnType<typeof createAdminSupabase>; workspaceId: string },
    id: string,
  ) => Promise<SetupStart | null>,
): Promise<SetupResult> {
  try {
    if (typeof brandId !== "string" || !UUID.test(brandId))
      throw new FactoryError("not_found", "That brand can't be set up.");
    if (!(await isSignedInOwner())) throw new FactoryError("signed_out", "Sign in again.");
    const workspace = await currentWorkspace();
    const ctx = { db: createAdminSupabase(), workspaceId: workspace.id };
    const start = await work(ctx, brandId);
    const view = await setupView(ctx.db, ctx.workspaceId, brandId);
    if (start) revalidatePath(`/accounts/brands/${brandId}`);
    return { ok: true, view, start };
  } catch (err) {
    if (err instanceof FactoryError) return { ok: false, error: err.message };
    console.error("Brand set-up action failed:", err);
    return { ok: false, error: "That didn't work. Check your connection and try again." };
  }
}

export async function startSetupAction(brandId: string, idea: string): Promise<SetupResult> {
  return run(brandId, (ctx, id) => startSetup(ctx, id, typeof idea === "string" ? idea : ""));
}

export async function pickSetupOption(
  brandId: string,
  step: string,
  index: number,
): Promise<SetupResult> {
  return run(brandId, (ctx, id) => {
    if (!isSetupStep(step)) throw new FactoryError("not_found", "Unknown step.");
    return pickOption(ctx, id, step, index);
  });
}

export async function redoSetupStep(
  brandId: string,
  step: string,
  note: string,
): Promise<SetupResult> {
  return run(brandId, (ctx, id) => {
    if (!isSetupStep(step)) throw new FactoryError("not_found", "Unknown step.");
    return redoStep(ctx, id, step, typeof note === "string" ? note : "");
  });
}

/** The set-up as it stands (the page checks while a session is drawing options). */
export async function loadSetup(brandId: string): Promise<SetupResult> {
  return run(brandId, () => Promise.resolve(null));
}
