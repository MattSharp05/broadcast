/**
 * Linked channels (ADR 0010). Pure: which mirror posts a due post gets.
 *
 * A Broadcast account (today an Instagram account) can link one TikTok and one YouTube channel.
 * The account keeps the slots and the backlog; when one of its posts comes due, each ready
 * channel gets a mirror post: the same video, caption and tags, pinned at that moment, pointing
 * back at the original (`parent_post_id`). The mirror then goes through the normal publish
 * machine on its own channel (its own retries, quota, stats), so a TikTok outage never holds up
 * Instagram, or the other way round. `posts (parent_post_id, account_id)` is unique, so a post is
 * mirrored to a channel at most once however often this runs.
 */

export type ChannelPlatform = "tiktok" | "youtube" | "fake";

export interface Channel {
  id: string;
  platform: string;
  handle: string;
  status: "ready" | "needs_attention" | "not_connected";
}

export interface MirrorSource {
  id: string;
  workspaceId: string;
  mediaId: string;
  caption: string;
  isAiGenerated: boolean;
  tags: readonly string[];
  /** Set on a mirror itself: mirrors are never mirrored again. */
  parentPostId: string | null;
  status: string;
}

export interface MirrorRow {
  workspace_id: string;
  account_id: string;
  media_id: string;
  caption: string;
  is_ai_generated: boolean;
  tags: string[];
  timing: "pinned";
  scheduled_at: string;
  status: "queued";
  parent_post_id: string;
}

/** Only posts that are about to go out are mirrored (not removed, failed or published ones). */
const MIRRORED_STATUSES = new Set(["queued", "publishing"]);

/**
 * The mirror posts a claimed post needs, at `now` (the workspace clock). Channels that need
 * attention are skipped: a mirror would only sit paused, and a reconnect would then post a pile of
 * old videos at once. The skipped ones are returned so the log can say so.
 */
export function mirrorsFor(
  post: MirrorSource,
  channels: readonly Channel[],
  now: Date,
): { rows: MirrorRow[]; skipped: Channel[] } {
  if (post.parentPostId || !MIRRORED_STATUSES.has(post.status)) return { rows: [], skipped: [] };
  const ready = channels.filter((c) => c.status === "ready");
  return {
    rows: ready.map((c) => ({
      workspace_id: post.workspaceId,
      account_id: c.id,
      media_id: post.mediaId,
      caption: post.caption,
      is_ai_generated: post.isAiGenerated,
      tags: [...post.tags],
      timing: "pinned",
      scheduled_at: now.toISOString(),
      status: "queued",
      parent_post_id: post.id,
    })),
    skipped: channels.filter((c) => c.status !== "ready"),
  };
}

/** "TikTok", "YouTube" (and "Instagram" for the account itself and Sandbox fakes). */
export function platformLabel(platform: string): string {
  if (platform === "tiktok") return "TikTok";
  if (platform === "youtube") return "YouTube";
  if (platform === "fake") return "Sandbox";
  return "Instagram";
}
