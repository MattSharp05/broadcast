/**
 * One render, one persona (BC-61; video-editor CLAUDE.md → Rules: "one video is never pushed
 * through several personas"). An avatar account is an account with an AI avatar assigned
 * (`avatars.account_id`). The same render (one media asset) may go to any number of accounts
 * without an avatar, but to at most one avatar account. Pure: the caller reads the accounts.
 */

export interface PersonaTarget {
  accountId: string;
  handle: string;
  /** The account has an AI avatar. */
  avatar: boolean;
}

/**
 * The avatar accounts the render would go out on, when that is more than one and the request
 * adds a post on one of them (otherwise null). `targets` are the accounts being added now;
 * `existing` the accounts that already have a post of this render (removed posts left out).
 */
export function personaConflict(input: {
  targets: readonly PersonaTarget[];
  existing: readonly PersonaTarget[];
}): string[] | null {
  if (!input.targets.some((t) => t.avatar)) return null;
  const handles = new Map<string, string>();
  for (const a of [...input.existing, ...input.targets]) {
    if (a.avatar && !handles.has(a.accountId)) handles.set(a.accountId, a.handle);
  }
  return handles.size > 1 ? [...handles.values()] : null;
}

/** The refusal shown to Matthew or returned by the content API. */
export function personaMessage(handles: readonly string[]): string {
  return `One render goes to one avatar account: this would post the same video as ${handles
    .map((h) => `@${h}`)
    .join(
      " and ",
    )}. Make a separate video for each persona (new wording, hook and voice), or post it to accounts without an avatar.`;
}
