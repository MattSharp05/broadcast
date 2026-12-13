/**
 * Cost metrics for Tracking (pure; playbook Ch 12, ADR 0010 → Costs): what each published
 * Factory video cost (Claude tokens and paid generation), how much of its making went on fixes
 * (revision share: redo and revise time ÷ all step time), and how many renders it took; summed
 * per routine or account, with a warning when the revision share stays high.
 */

import { NO_TOKENS, addTotals, totalTokens, type TokenTotals } from "./factory/usage";

/** Above this share of the time on fixes, a video counts towards the warning. */
export const REVISION_SHARE_LIMIT = 0.3;
/** How many videos in a row above the limit raise the warning. */
export const REVISION_STREAK = 3;

export interface VideoCost {
  /** Paid generation (face clips, 3D models), as the budget counts it. */
  spendUsd: number;
  renderAttempts: number;
  /** Seconds of finished step runs that were redos or revise sessions. */
  fixSeconds: number;
  /** Seconds of every finished step run. */
  totalSeconds: number;
}

export interface CostedVideo {
  id: string;
  accountId: string;
  routineId: string | null;
  publishedAt: string | null;
  tokens: TokenTotals | null;
  cost: VideoCost | null;
}

/** Fix time ÷ all time; null when no run was timed. */
export function revisionShare(
  cost: Pick<VideoCost, "fixSeconds" | "totalSeconds"> | null,
): number | null {
  if (!cost || !(cost.totalSeconds > 0)) return null;
  return Math.min(1, Math.max(0, cost.fixSeconds / cost.totalSeconds));
}

export interface CostSummary {
  /** Published Factory videos in the set (with a cost record). */
  videos: number;
  /** Of those, how many reported tokens. */
  withTokens: number;
  tokens: TokenTotals;
  /** Average tokens per video that reported them; null when none did. */
  tokensPerVideo: number | null;
  spendUsd: number;
  spendPerVideo: number | null;
  /** All fix time ÷ all time over the set (long videos weigh more); null without timings. */
  revisionShare: number | null;
  renderAttempts: number;
  rendersPerVideo: number | null;
}

export function costSummary(videos: readonly CostedVideo[]): CostSummary {
  const costed = videos.filter((v) => v.cost !== null);
  const withTokens = costed.filter((v) => v.tokens !== null);
  const tokens = withTokens.reduce((t, v) => addTotals(t, v.tokens ?? NO_TOKENS), NO_TOKENS);
  let spend = 0;
  let fix = 0;
  let total = 0;
  let renders = 0;
  for (const v of costed) {
    spend += v.cost?.spendUsd ?? 0;
    fix += v.cost?.fixSeconds ?? 0;
    total += v.cost?.totalSeconds ?? 0;
    renders += v.cost?.renderAttempts ?? 0;
  }
  const n = costed.length;
  return {
    videos: n,
    withTokens: withTokens.length,
    tokens,
    tokensPerVideo: withTokens.length ? totalTokens(tokens) / withTokens.length : null,
    spendUsd: Math.round(spend * 10000) / 10000,
    spendPerVideo: n ? spend / n : null,
    revisionShare: revisionShare({ fixSeconds: fix, totalSeconds: total }),
    renderAttempts: renders,
    rendersPerVideo: n ? renders / n : null,
  };
}

export interface RevisionWarning {
  by: "routine" | "account";
  /** The routine's or account's id. */
  id: string;
  /** How many videos in a row (the newest included) are above the limit. */
  streak: number;
  /** Their shares, newest first. */
  shares: number[];
}

/**
 * Routines and accounts whose newest videos (by publish time, videos without a timing left out)
 * have been above the revision-share limit three or more times running.
 */
export function revisionWarnings(videos: readonly CostedVideo[]): RevisionWarning[] {
  const out: RevisionWarning[] = [];
  const groups: { by: "routine" | "account"; key: (v: CostedVideo) => string | null }[] = [
    { by: "routine", key: (v) => v.routineId },
    { by: "account", key: (v) => v.accountId },
  ];
  for (const g of groups) {
    const lists = new Map<string, { at: number; share: number }[]>();
    for (const v of videos) {
      const id = g.key(v);
      const share = revisionShare(v.cost);
      if (!id || share === null) continue;
      const at = v.publishedAt ? Date.parse(v.publishedAt) : 0;
      lists.set(id, [...(lists.get(id) ?? []), { at, share }]);
    }
    for (const [id, list] of lists) {
      const newest = [...list].sort((a, b) => b.at - a.at);
      const shares: number[] = [];
      for (const x of newest) {
        if (x.share <= REVISION_SHARE_LIMIT) break;
        shares.push(x.share);
      }
      if (shares.length >= REVISION_STREAK)
        out.push({ by: g.by, id, streak: shares.length, shares });
    }
  }
  return out;
}

export interface RoutineCostRow extends CostSummary {
  routineId: string | null;
}

/** One summary per routine (null: videos made outside a routine), most videos first. */
export function costsByRoutine(videos: readonly CostedVideo[]): RoutineCostRow[] {
  const groups = new Map<string | null, CostedVideo[]>();
  for (const v of videos) {
    if (!v.cost) continue;
    groups.set(v.routineId, [...(groups.get(v.routineId) ?? []), v]);
  }
  return [...groups.entries()]
    .map(([routineId, list]) => ({ routineId, ...costSummary(list) }))
    .sort((a, b) => b.videos - a.videos);
}

/** "38%"; "—" when unknown. */
export function shareLabel(share: number | null): string {
  return share === null ? "—" : `${Math.round(share * 100)}%`;
}
