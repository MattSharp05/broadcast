/**
 * Variety across a routine's plan, shared by hook techniques and script structures: never the same
 * value twice in a row on one account, and no value on more than about a third of a plan of four or
 * more slots. Slots with an empty value are ignored (their own "required" issue covers them).
 */

/** At most this share of a plan may use one value (rounded up, at least 1). */
export const MAX_ROTATION_SHARE = 1 / 3;

export interface RotationSlot {
  slotId: string;
  accountId: string;
  position: number;
  value: string;
}

/** One message per offending slot; `field` names the brief field in the messages ("hook_technique"). */
export function rotationIssues(
  slots: readonly RotationSlot[],
  field: string,
  noun: string,
): { slotId: string; message: string }[] {
  const issues: { slotId: string; message: string }[] = [];
  const withValue = slots.filter((s) => s.value);
  const byAccount = new Map<string, RotationSlot[]>();
  for (const s of withValue) byAccount.set(s.accountId, [...(byAccount.get(s.accountId) ?? []), s]);
  for (const list of byAccount.values()) {
    list.sort((a, b) => a.position - b.position);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur && prev?.value === cur.value)
        issues.push({
          slotId: cur.slotId,
          message: `${field} "${cur.value}" follows itself on this account: rotate ${noun}.`,
        });
    }
  }
  // Small plans (under 4 slots) are exempt from the share rule: a third of 2 is still 1.
  if (withValue.length >= 4) {
    const cap = Math.max(1, Math.ceil(withValue.length * MAX_ROTATION_SHARE));
    const counts = new Map<string, RotationSlot[]>();
    for (const s of withValue) counts.set(s.value, [...(counts.get(s.value) ?? []), s]);
    for (const [value, list] of counts) {
      if (list.length <= cap) continue;
      const over = [...list].sort((a, b) => a.position - b.position).slice(cap);
      for (const s of over)
        issues.push({
          slotId: s.slotId,
          message: `${field} "${value}" is on ${list.length} of ${withValue.length} slots (at most ${cap}): use another one.`,
        });
    }
  }
  return issues;
}
