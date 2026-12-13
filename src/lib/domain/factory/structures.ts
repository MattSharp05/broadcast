import mirror from "@/lib/factory/structures.data";
import { rotationIssues } from "./rotation";

/**
 * Script structures (The Explainer Playbook ch 5), mirrored from video-editor
 * (`.claude/skills/video-script/references/structures.json`) into `src/lib/factory/structures.data.ts`
 * by `node scripts/sync-structures.mjs`. The planner assigns one per slot and rotates them like hook
 * techniques; the script step records it; the recipe, the Posts tab and Insights carry it.
 */

export interface Structure {
  id: string;
  name: string;
  /** What the viewer brings and what to watch out for, in one line. */
  about: string;
  parts: readonly string[];
  /** Each part's share of the runtime, in percent (the book's illustrative shares). */
  proportions: readonly number[];
}

export const STRUCTURES: readonly Structure[] = mirror.structures.map((s) => ({
  id: s.id,
  name: s.name,
  about: `For a viewer who ${s.viewer_brings}. Watch out: ${s.watch_out}.`,
  parts: s.parts,
  proportions: s.proportions,
}));

export const STRUCTURE_IDS: readonly string[] = STRUCTURES.map((s) => s.id);

const NAMES = new Map(STRUCTURES.map((s) => [s.id, s.name]));

/** A structure id as its name; unknown ids are shown as they are. */
export function structureLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return NAMES.get(id) ?? id;
}

export interface StructureSlot {
  slotId: string;
  accountId: string;
  position: number;
  structure: string;
}

/**
 * Variety across a plan: never the same structure twice in a row on one account, and none on more
 * than about a third of a plan of four or more slots. One message per offending slot.
 */
export function structureRotationIssues(
  slots: readonly StructureSlot[],
): { slotId: string; message: string }[] {
  return rotationIssues(
    slots.map((s) => ({ ...s, value: s.structure })),
    "structure",
    "structures",
  );
}
