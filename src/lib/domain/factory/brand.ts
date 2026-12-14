import { COLOR_ROLE_JOBS, isEmptyKit, type BrandKit } from "../brand-kit";

/**
 * How a factory video follows its account's brand (ADR 0011, BC-49). The brand overrides the
 * style pack: the pack sets the rendering technique; the brand's colours, fonts, signature and
 * never-list win. Pure: the loaders read the brand.
 */

export interface BrandSource {
  id: string;
  name: string;
  promise: string;
  kit: BrandKit;
  kitVersion: number;
  voiceKey: string | null;
}

/** `video.brand` in the factory brief (docs/factory-api.md). */
export interface BriefBrand {
  id: string;
  name: string;
  promise: string;
  kit: BrandKit;
  kit_version: number;
  /** What each palette role is for, so a session uses each colour for its one job. */
  color_roles: Record<string, string>;
  voice: string | null;
  rule: string;
}

export const BRAND_OVER_STYLE =
  "The brand overrides the style pack: the pack sets the rendering technique; the brand's colours, fonts, signature and never-list win.";

/** The brand as the brief sends it; null for a brand without a kit (made before kits existed). */
export function briefBrand(brand: BrandSource | null): BriefBrand | null {
  if (!brand || isEmptyKit(brand.kit)) return null;
  return {
    id: brand.id,
    name: brand.name,
    promise: brand.promise,
    kit: brand.kit,
    kit_version: brand.kitVersion,
    color_roles: COLOR_ROLE_JOBS,
    voice: brand.voiceKey,
    rule: BRAND_OVER_STYLE,
  };
}

/** A new video's voice: the one chosen, else the brand's. */
export function defaultVoice(
  chosen: string | null | undefined,
  brand: BrandSource | null,
): string | null {
  return chosen ?? brand?.voiceKey ?? null;
}

/** What a delivered video's recipe keeps of the brand: the kit as it was at delivery. */
export interface RecipeBrand {
  id: string;
  kit_version: number;
  kit: BrandKit;
}

export function recipeBrand(brand: BrandSource | null): RecipeBrand | null {
  if (!brand || isEmptyKit(brand.kit)) return null;
  // A deep copy: later edits to the brand never reach a recipe already written.
  return { id: brand.id, kit_version: brand.kitVersion, kit: structuredClone(brand.kit) };
}
