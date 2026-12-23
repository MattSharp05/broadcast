/** Whether a style draws flat (2D) or in space (3D), for routines' rules per post (ADR 0014). */

export type StyleLook = "2d" | "3d";

/** The styles made in 3D; every other style is 2D. A test checks each key is a real style. */
export const STYLES_3D: readonly string[] = ["luminous-3d", "realistic-3d"];

export function styleLook(key: string): StyleLook {
  return STYLES_3D.includes(key) ? "3d" : "2d";
}

export function stylesWithLook(keys: readonly string[], look: StyleLook): string[] {
  return keys.filter((k) => styleLook(k) === look);
}
