import type { RecipeBrand } from "./brand";
import { hookLabel } from "./hook-types";
import { structureLabel } from "./structures";

/**
 * Every factory video carries a recipe: each part as a tag, stored on its media row
 * (`media_assets.recipe`) so the post drawer can show it next to performance, and so later A/B
 * comparisons can group by any part.
 */

export interface Recipe {
  v: 1;
  production_id: string;
  style: string | null;
  avatar: string | null;
  avatar_version: number | null;
  face_model: string | null;
  /** Share of the video's length the avatar is on screen (0–1). */
  face_share: number | null;
  voice: string | null;
  music: string | null;
  hook: string | null;
  /** The hook's verbal technique and frame-0 approach (hook-types ids); absent on older recipes. */
  hook_technique?: string | null;
  visual_hook?: string | null;
  /** The script structure (structures.json id); absent on older recipes. */
  structure?: string | null;
  script_version: number | null;
  series: string | null;
  cost_usd: number;
  /** Free-form extra tags (layout, experiment arm…). */
  tags: Record<string, string>;
  /** The brand kit the video followed, as it was at delivery (ADR 0011); absent on older recipes. */
  brand?: RecipeBrand | null;
}

export interface RecipeInput {
  productionId: string;
  style: string | null;
  avatarName: string | null;
  avatarVersion: number | null;
  faceModel: string | null;
  faceShare: number | null;
  voice: string | null;
  music: string | null;
  hook: string | null;
  hookTechnique?: string | null;
  visualHook?: string | null;
  structure?: string | null;
  scriptVersion: number | null;
  series: string | null;
  costUsd: number;
  tags?: Record<string, string>;
  brand?: RecipeBrand | null;
}

export function buildRecipe(input: RecipeInput): Recipe {
  const useAvatar = Boolean(input.avatarName);
  return {
    v: 1,
    production_id: input.productionId,
    style: input.style,
    avatar: input.avatarName,
    avatar_version: useAvatar ? input.avatarVersion : null,
    face_model: useAvatar ? input.faceModel : null,
    face_share: useAvatar ? clampShare(input.faceShare) : null,
    voice: input.voice,
    music: input.music,
    hook: input.hook,
    hook_technique: input.hookTechnique ?? null,
    visual_hook: input.visualHook ?? null,
    structure: input.structure ?? null,
    script_version: input.scriptVersion,
    series: input.series,
    cost_usd: Math.round(input.costUsd * 10_000) / 10_000,
    tags: input.tags ?? {},
    brand: input.brand ?? null,
  };
}

function clampShare(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
}

export interface RecipeRow {
  label: string;
  value: string;
}

/** The recipe as label/value rows for the post drawer (parts that are set). */
export function recipeRows(recipe: unknown): RecipeRow[] {
  if (!recipe || typeof recipe !== "object") return [];
  const r = recipe as Partial<Recipe>;
  const rows: RecipeRow[] = [];
  const add = (label: string, value: string | number | null | undefined) => {
    if (value === null || value === undefined || value === "") return;
    rows.push({ label, value: String(value) });
  };
  add("Style", r.style);
  if (r.avatar) add("Avatar", `${r.avatar}${r.avatar_version ? ` v${r.avatar_version}` : ""}`);
  add("Face model", r.face_model);
  if (typeof r.face_share === "number") add("Face share", `${Math.round(r.face_share * 100)}%`);
  add("Voice", r.voice);
  add("Music", r.music);
  add("Hook", r.hook);
  add("Hook technique", hookLabel(r.hook_technique));
  add("Opening picture", hookLabel(r.visual_hook));
  add("Structure", structureLabel(r.structure));
  if (r.script_version) add("Script", `v${r.script_version}`);
  add("Series", r.series);
  if (r.brand) add("Brand kit", `v${r.brand.kit_version}`);
  if (typeof r.cost_usd === "number") add("Cost", `$${r.cost_usd.toFixed(2)}`);
  return rows;
}
