"use server";

import { revalidatePath } from "next/cache";
import { createAdminSupabase } from "@/lib/db/admin";
import { isSignedInOwner } from "@/lib/db/auth";
import { currentWorkspace } from "@/lib/db/workspace";
import { runReadings, type ReadingsRun } from "@/lib/insights/readings";

/**
 * "Write readings now" on the Insights tab (ADR 0012): runs the readings loop at once, whatever the
 * daily spacing says. Live: fires one readings session (or gives the prompt to paste); Sandbox: the
 * fake runner writes canned readings. Service role, after checking the signed-in owner.
 */
export async function runReadingsAction(): Promise<
  { ok: true; value: ReadingsRun } | { ok: false; error: string }
> {
  if (!(await isSignedInOwner())) return { ok: false, error: "Sign in again." };
  try {
    const workspace = await currentWorkspace();
    const value = await runReadings(createAdminSupabase(), workspace.id, { force: true });
    revalidatePath("/insights");
    return { ok: true, value };
  } catch (err) {
    console.error("Insights readings failed:", err);
    return { ok: false, error: "That didn't work. Check your connection and try again." };
  }
}
