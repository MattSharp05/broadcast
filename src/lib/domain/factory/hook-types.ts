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

/** At most this share of a plan may use one verbal technique (rounded up, at least 1). */
export const MAX_TECHNIQUE_SHARE = 1 / 3;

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
  const issues: { slotId: string; message: string }[] = [];
  const withTech = slots.filter((s) => s.technique);
  const byAccount = new Map<string, TechniqueSlot[]>();
  for (const s of withTech) byAccount.set(s.accountId, [...(byAccount.get(s.accountId) ?? []), s]);
  for (const list of byAccount.values()) {
    list.sort((a, b) => a.position - b.position);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur && prev?.technique === cur.technique)
        issues.push({
          slotId: cur.slotId,
          message: `hook_technique "${cur.technique}" follows itself on this account: rotate techniques.`,
        });
    }
  }
  // Small plans (under 4 slots) are exempt from the share rule: a third of 2 is still 1.
  if (withTech.length >= 4) {
    const cap = Math.max(1, Math.ceil(withTech.length * MAX_TECHNIQUE_SHARE));
    const counts = new Map<string, TechniqueSlot[]>();
    for (const s of withTech) counts.set(s.technique, [...(counts.get(s.technique) ?? []), s]);
    for (const [tech, list] of counts) {
      if (list.length <= cap) continue;
      const over = [...list].sort((a, b) => a.position - b.position).slice(cap);
      for (const s of over)
        issues.push({
          slotId: s.slotId,
          message: `hook_technique "${tech}" is on ${list.length} of ${withTech.length} slots (at most ${cap}): use another technique.`,
        });
    }
  }
  return issues;
}
