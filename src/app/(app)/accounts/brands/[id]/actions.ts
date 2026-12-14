"use server";

import { revalidatePath } from "next/cache";
import { saveBrand, type BrandPatch, type BrandRecord } from "@/lib/db/brands";
import { createServerSupabase } from "@/lib/db/server";
import { currentWorkspaceKind } from "@/lib/db/workspace";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { cleanBrandName } from "@/lib/domain/accounts";
import type { BrandKit, KitIssue } from "@/lib/domain/brand-kit";

/**
 * The brand page's edits (ADR 0011, BC-48), as the signed-in user (RLS) on the workspace the
 * dashboard shows. A kit is validated before anything is written; its issues come back per field.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BrandSaveResult =
  { ok: true; brand: BrandRecord } | { ok: false; error: string; issues?: KitIssue[] };

export interface BrandEdit {
  name?: string;
  idea?: string;
  promise?: string;
  /** Parts of the kit to replace; merged on the server with the kit as stored now. */
  kitParts?: Partial<BrandKit>;
  voiceKey?: string | null;
}

const IDEA_MAX = 2000;
const PROMISE_MAX = 200;

export async function saveBrandEdit(brandId: string, edit: BrandEdit): Promise<BrandSaveResult> {
  if (typeof brandId !== "string" || !UUID.test(brandId)) {
    return { ok: false, error: "That brand can't be changed." };
  }
  const patch: BrandPatch = {};
  if (edit.name !== undefined) {
    const name = cleanBrandName(edit.name);
    if (!name) return { ok: false, error: "Give the brand a name." };
    patch.name = name;
  }
  if (edit.idea !== undefined) {
    const idea = edit.idea.trim();
    if (idea.length > IDEA_MAX) {
      return { ok: false, error: `Keep the idea to ${IDEA_MAX} characters.` };
    }
    patch.idea = idea;
  }
  if (edit.promise !== undefined) {
    const promise = edit.promise.trim();
    if (promise.length > PROMISE_MAX) {
      return { ok: false, error: `Keep the promise to ${PROMISE_MAX} characters (one line).` };
    }
    patch.promise = promise;
  }
  if (edit.kitParts !== undefined) patch.kitParts = edit.kitParts;
  if (edit.voiceKey !== undefined) patch.voiceKey = edit.voiceKey === "" ? null : edit.voiceKey;

  try {
    const db = await createServerSupabase();
    const workspaceId = WORKSPACE_IDS[await currentWorkspaceKind()];
    const res = await saveBrand(db, workspaceId, brandId, patch);
    if (!res.ok) {
      if ("issues" in res) {
        return {
          ok: false,
          error: "Some parts need fixing before they can be saved.",
          issues: res.issues,
        };
      }
      return { ok: false, error: "That brand no longer exists." };
    }
    revalidatePath(`/accounts/brands/${brandId}`);
    if (patch.name) revalidatePath("/accounts");
    return { ok: true, brand: res.brand };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "Couldn't save. Check your connection and try again." };
  }
}
