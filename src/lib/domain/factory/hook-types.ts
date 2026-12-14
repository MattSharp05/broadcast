import { MAX_ROTATION_SHARE, rotationIssues } from "./rotation";
import mirror from "@/lib/factory/hook-types.data";

/**
 * Hook techniques, mirrored from video-editor (`.claude/skills/video-script/references/hook-types.json`
 * and `hooks.json`) into `src/lib/factory/hook-types.data.ts` by `node scripts/sync-hook-types.mjs`.
 * A video's hook is a pair: a verbal technique (what is said first) and a visual approach (what
 * frame 0 shows). Explainer accounts use the explainer set; avatar accounts use the creator
 * formulas. The planner assigns a technique per slot, the script step records the pair, and the
 * recipe and the Posts tab carry it so Tracking can show which techniques do well.
 */

export interface HookTechnique {
  id: string;
  name: string;
  /** One line on how it works (explainer verbal), the frame-0 picture (visual) or the template (creator). */
  about: string;
}

export const VERBAL_TECHNIQUES: readonly HookTechnique[] = mirror.verbal.map((v) => ({
  id: v.id,
  name: v.name,
  about: v.how,
}));

export const VISUAL_APPROACHES: readonly HookTechnique[] = mirror.visual.map((v) => ({
  id: v.id,
  name: v.name,
  about: v.frame0,
}));

export const CREATOR_FORMULAS: readonly HookTechnique[] = mirror.creator.map((c) => ({
  id: c.id,
  name: c.name,
  about: c.template,
}));

/** The verbal techniques a plan may use: the creator formulas when the routine uses an avatar. */
export function techniquesFor(useAvatar: boolean): readonly HookTechnique[] {
  return useAvatar ? CREATOR_FORMULAS : VERBAL_TECHNIQUES;
}

const NAMES = new Map<string, string>(
  [...VERBAL_TECHNIQUES, ...VISUAL_APPROACHES, ...CREATOR_FORMULAS].map((t) => [t.id, t.name]),
);

/** A technique or approach id as a label ("refutation" → its name); unknown ids are shown as they are. */
export function hookLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return NAMES.get(id) ?? id;
}

/**
 * The hook (the video's first spoken line, the planner's `hook`) has at most this many words:
 * one number for the planner and the hook rules (video-script hook-types.md: "its first sentence
 * is the routine planner's hook, under 12 words"; ear rules: sentences of 12 words or fewer).
 */
export const HOOK_WORDS_MAX = 12;

/** Words in a line (runs of letters, digits and apostrophes; "don't" is one word). */
export function wordCount(line: string): number {
  return (line.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

/** Why a hook is too long, or null when it fits HOOK_WORDS_MAX. */
export function hookLengthIssue(hook: string): string | null {
  const n = wordCount(hook);
  return n > HOOK_WORDS_MAX
    ? `hook is ${n} words; keep it to ${HOOK_WORDS_MAX} or fewer (the first spoken line).`
    : null;
}

/** At most this share of a plan may use one verbal technique (rounded up, at least 1). */
export const MAX_TECHNIQUE_SHARE = MAX_ROTATION_SHARE;

export interface TechniqueSlot {
  slotId: string;
  accountId: string;
  position: number;
  technique: string;
}

/**
 * Variety across a plan (video-editor hook-types.md → Variety): never the same verbal technique
 * twice in a row on one account, and no technique on more than about a third of the plan.
 * Returns one message per offending slot.
 */
export function techniqueRotationIssues(
  slots: readonly TechniqueSlot[],
): { slotId: string; message: string }[] {
  return rotationIssues(
    slots.map((s) => ({ ...s, value: s.technique })),
    "hook_technique",
    "techniques",
  );
}
