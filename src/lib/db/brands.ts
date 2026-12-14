import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  brandKitIssues,
  parseBrandKit,
  type BrandKit,
  type KitIssue,
} from "@/lib/domain/brand-kit";
import type { Database, Json } from "./types";

/**
 * A brand's kit, idea, promise and voiceover (ADR 0011). Every query is scoped by workspace_id.
 * Saving the kit bumps kit_version, so a video's recipe can name the kit it followed.
 */

type Db = SupabaseClient<Database>;

export interface BrandRecord {
  id: string;
  name: string;
  idea: string;
  promise: string;
  kit: BrandKit;
  kitVersion: number;
  voiceKey: string | null;
}

const COLUMNS = "id, name, idea, promise, kit, kit_version, voice_key";

type Row = Pick<
  Database["public"]["Tables"]["brands"]["Row"],
  "id" | "name" | "idea" | "promise" | "kit" | "kit_version" | "voice_key"
>;

function toRecord(row: Row): BrandRecord {
  return {
    id: row.id,
    name: row.name,
    idea: row.idea,
    promise: row.promise,
    kit: parseBrandKit(row.kit),
    kitVersion: row.kit_version,
    voiceKey: row.voice_key,
  };
}

export async function getBrand(
  db: Db,
  workspaceId: string,
  brandId: string,
): Promise<BrandRecord | null> {
  const res = await db
    .from("brands")
    .select(COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("id", brandId)
    .maybeSingle();
  if (res.error) throw new Error(`Reading the brand failed: ${res.error.message}`);
  return res.data ? toRecord(res.data) : null;
}

export interface BrandPatch {
  name?: string;
  idea?: string;
  promise?: string;
  /** The whole new kit; validated before saving. */
  kit?: BrandKit;
  /**
   * Parts of the kit to replace (palette, typefaces, …), merged into the kit as stored now, so
   * two parts saved close together never overwrite each other. Ignored when `kit` is given.
   */
  kitParts?: Partial<BrandKit>;
  voiceKey?: string | null;
}

export type SaveBrandResult =
  | { ok: true; brand: BrandRecord }
  | { ok: false; issues: KitIssue[] }
  | { ok: false; notFound: true };

/**
 * Saves a patch. A kit is checked with brandKitIssues first (nothing is written if it has
 * issues). kit_version goes up by one whenever the kit or the voice changes.
 */
export async function saveBrand(
  db: Db,
  workspaceId: string,
  brandId: string,
  patch: BrandPatch,
): Promise<SaveBrandResult> {
  // Two parts saved close together: the later one re-reads the brand and merges again.
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await trySave(db, workspaceId, brandId, patch);
    if (res !== "conflict") return res;
  }
  throw new Error("Saving the brand failed: it kept changing meanwhile; reload and try again.");
}

async function trySave(
  db: Db,
  workspaceId: string,
  brandId: string,
  patch: BrandPatch,
): Promise<SaveBrandResult | "conflict"> {
  const current = await getBrand(db, workspaceId, brandId);
  if (!current) return { ok: false, notFound: true };

  const update: Database["public"]["Tables"]["brands"]["Update"] = {};
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.idea !== undefined) update.idea = patch.idea.trim();
  if (patch.promise !== undefined) update.promise = patch.promise.trim();

  let bump = false;
  const nextKit =
    patch.kit ?? (patch.kitParts !== undefined ? { ...current.kit, ...patch.kitParts } : undefined);
  if (nextKit !== undefined) {
    const kit = parseBrandKit(nextKit);
    const issues = brandKitIssues(kit);
    if (issues.length) return { ok: false, issues };
    update.kit = kit as unknown as NonNullable<Json>;
    bump = true;
  }
  if (patch.voiceKey !== undefined && patch.voiceKey !== current.voiceKey) {
    update.voice_key = patch.voiceKey;
    bump = true;
  }
  if (bump) update.kit_version = current.kitVersion + 1;

  if (Object.keys(update).length === 0) return { ok: true, brand: current };

  // Only save if nobody else bumped the version meanwhile (last writer doesn't silently win).
  const res = await db
    .from("brands")
    .update(update)
    .eq("workspace_id", workspaceId)
    .eq("id", brandId)
    .eq("kit_version", current.kitVersion)
    .select(COLUMNS)
    .maybeSingle();
  if (res.error) throw new Error(`Saving the brand failed: ${res.error.message}`);
  if (!res.data) return "conflict";
  return { ok: true, brand: toRecord(res.data) };
}

/** The brand of an account (for a factory video), or null when the account has none or is unset. */
export async function brandOfAccount(
  db: Db,
  workspaceId: string,
  accountId: string | null,
): Promise<BrandRecord | null> {
  if (!accountId) return null;
  const res = await db
    .from("social_accounts")
    .select(`brands(${COLUMNS})`)
    .eq("workspace_id", workspaceId)
    .eq("id", accountId)
    .maybeSingle();
  if (res.error) throw new Error(`Reading the account's brand failed: ${res.error.message}`);
  return res.data?.brands ? toRecord(res.data.brands) : null;
}
