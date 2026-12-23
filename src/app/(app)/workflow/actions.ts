"use server";

import { revalidatePath } from "next/cache";
import { nowFor } from "@/lib/clock";
import type { ActionResult, AddContentInput, AddedContent } from "@/features/content/types";
import { NotFoundError, saveAccountSlots } from "@/lib/db/accounts";
import {
  FailedPostError,
  removeFailedPost,
  replaceFailedVideo,
  retryFailedPost,
} from "@/lib/db/failed-posts";
import { ContentError, carouselMedia, queueContent, type NewMedia } from "@/lib/db/posts";
import {
  MoveError,
  QueueEditError,
  editPost,
  movePost,
  postNow,
  removePost,
} from "@/lib/db/queue-edit";
import { createServerSupabase } from "@/lib/db/server";
import {
  SlidesError,
  StoredVideoError,
  areSlidesOf,
  isUploadOf,
  probeStoredVideo,
  readStoredSlides,
  removeUnusedUpload,
} from "@/lib/db/videos";
import { currentWorkspace } from "@/lib/db/workspace";
import { addedMessage, firstTime, localInputToUtc, type ContentTiming } from "@/lib/domain/content";
import { SLOTS_MAX } from "@/lib/domain/add-account";
import { REPLACED_MESSAGE, RETRY_MESSAGE, removedFailedMessage } from "@/lib/domain/failed-posts";
import {
  EDIT_MESSAGES,
  POST_NOW_MESSAGE,
  removedMessage,
  savedMessage,
  slotsMessage,
} from "@/lib/domain/queue-edit";
import type {
  MovePostInput,
  MovedChange,
  QueueChange,
  ReplaceVideoInput,
  SavePostInput,
  SaveSlotsInput,
} from "@/features/drawers/edit-types";
import {
  MOVE_UNDONE_MESSAGE,
  movedMessage,
  type MovePlacement,
  type MoveTarget,
} from "@/lib/domain/move";
import { checkReel, videoContentType } from "@/lib/media/checks";
import { Mp4Error } from "@/lib/media/mp4";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FAILED = "Couldn't add it. Check your connection and try again.";

function invalid(error: string): ActionResult<never> {
  return { ok: false, error };
}

/**
 * Add content, last step (ADR 0005): the video is in Storage; check it again on the server (read
 * from Storage, not the browser's word), then queue one post per chosen account and re-time the
 * queues. Acts as the signed-in user (RLS) on the workspace the dashboard shows.
 */
export async function addContent(input: AddContentInput): Promise<ActionResult<AddedContent>> {
  // Server actions take whatever the browser sends: check the shape before trusting the type.
  const raw = input as unknown as Record<string, unknown> | null;
  const rawTiming = raw?.timing as Record<string, unknown> | null | undefined;
  if (
    !raw ||
    typeof raw.videoPath !== "string" ||
    typeof raw.caption !== "string" ||
    typeof raw.fileName !== "string" ||
    !Array.isArray(raw.accountIds) ||
    raw.accountIds.some((id) => typeof id !== "string" || !UUID.test(id)) ||
    (raw.slides !== undefined &&
      (!Array.isArray(raw.slides) ||
        raw.slides.some(
          (s: Record<string, unknown> | null) =>
            typeof s?.path !== "string" || typeof s.alt !== "string",
        ))) ||
    (raw.thumbnailPath !== null && typeof raw.thumbnailPath !== "string") ||
    !rawTiming ||
    (rawTiming.kind !== "queue" &&
      (rawTiming.kind !== "pinned" || typeof rawTiming.local !== "string"))
  ) {
    return invalid("That video can't be added. Reload the page and try again.");
  }

  try {
    const db = await createServerSupabase();
    const workspace = await currentWorkspace();
    const now = nowFor(workspace);
    const timezone = workspace.timezone ?? "UTC";
    const slidePaths = input.slides?.map((s) => s.path);
    if (
      slidePaths
        ? !areSlidesOf(workspace.id, slidePaths)
        : !isUploadOf(workspace.id, input.videoPath, input.thumbnailPath)
    ) {
      return invalid("That upload belongs to the other workspace. Upload it again.");
    }
    const uploaded =
      slidePaths ?? [input.videoPath, input.thumbnailPath].filter((p): p is string => !!p);

    const result = await queueUpload(db, input, { workspaceId: workspace.id, now, timezone });
    // Anything but success: the upload won't be used, so it doesn't stay in the bucket.
    if (!result.ok) await removeUnusedUpload(db, workspace.id, uploaded);
    else {
      revalidatePath("/workflow");
      revalidatePath("/accounts");
    }
    return result;
  } catch (err) {
    console.error(err);
    return invalid(FAILED);
  }
}

/**
 * The server's own check of an uploaded video (ADR 0005): read from Storage, not the browser's
 * word, against the Reel rules. The media columns when it passes.
 */
async function checkStoredUpload(
  db: Awaited<ReturnType<typeof createServerSupabase>>,
  videoPath: string,
  fileName: string,
): Promise<ActionResult<Omit<NewMedia, "thumbnailPath">>> {
  let stored;
  try {
    stored = await probeStoredVideo(db, videoPath);
  } catch (err) {
    if (err instanceof StoredVideoError) return invalid(err.message);
    if (err instanceof Mp4Error) {
      return invalid(`${err.message} Reels must be an MP4 or MOV video.`);
    }
    throw err;
  }
  const issues = checkReel(
    {
      bytes: stored.bytes,
      fileName,
      mimeType: videoContentType({ bytes: stored.bytes, fileName: videoPath }),
    },
    stored.info,
  );
  if (issues.length > 0) return invalid(issues.map((i) => i.message).join(" "));
  return {
    ok: true,
    value: {
      storagePath: videoPath,
      durationS: Math.round(stored.info.durationS * 1000) / 1000,
      width: stored.info.width,
      height: stored.info.height,
      bytes: stored.bytes,
    },
  };
}

/** Checks the stored video and queues it; any refusal comes back as `{ ok: false }`. */
async function queueUpload(
  db: Awaited<ReturnType<typeof createServerSupabase>>,
  input: AddContentInput,
  ctx: { workspaceId: string; now: Date; timezone: string },
): Promise<ActionResult<AddedContent>> {
  const { now, timezone } = ctx;
  try {
    let timing: ContentTiming = { kind: "queue" };
    if (input.timing.kind === "pinned") {
      const at = localInputToUtc(input.timing.local, timezone);
      if (!at) return invalid("Choose a date and time to pin the post to.");
      timing = { kind: "pinned", at };
    }

    let media: NewMedia;
    if (input.slides) {
      media = carouselMedia(await readStoredSlides(db, input.slides));
    } else {
      const checked = await checkStoredUpload(db, input.videoPath, input.fileName);
      if (!checked.ok) return checked;
      media = { ...checked.value, thumbnailPath: input.thumbnailPath };
    }

    const queued = await queueContent(db, {
      workspaceId: ctx.workspaceId,
      timezone,
      now,
      media,
      caption: input.caption.trim(),
      accountIds: input.accountIds,
      timing,
    });
    return {
      ok: true,
      value: {
        message: addedMessage(
          queued.posts.length,
          firstTime(queued.posts.map((p) => p.scheduledAt)),
          now,
          timezone,
        ),
        postIds: queued.posts.map((p) => p.id),
      },
    };
  } catch (err) {
    if (err instanceof ContentError || err instanceof SlidesError) return invalid(err.message);
    console.error(err);
    return invalid(FAILED);
  }
}

// ── Editing the queue (BC-18) ──────────────────────────────────────────────────────────────────

const EDIT_FAILED = "Couldn't save the change. Check your connection and try again.";

/** The signed-in user's client and the workspace the dashboard shows, with its clock. */
async function queueContext() {
  const db = await createServerSupabase();
  const workspace = await currentWorkspace();
  return {
    db,
    ctx: {
      workspaceId: workspace.id,
      now: nowFor(workspace),
      timezone: workspace.timezone ?? "UTC",
    },
  };
}

function refreshed<T>(value: T): ActionResult<T> {
  revalidatePath("/workflow");
  revalidatePath("/accounts");
  return { ok: true, value };
}

function editFailed(err: unknown): ActionResult<never> {
  if (err instanceof QueueEditError || err instanceof MoveError) return invalid(err.message);
  if (err instanceof NotFoundError || err instanceof FailedPostError) return invalid(err.message);
  console.error(err);
  return invalid(EDIT_FAILED);
}

/** "Save changes" in a waiting post's drawer: caption and timing. */
export async function savePost(input: SavePostInput): Promise<ActionResult<QueueChange>> {
  const raw = input as unknown as Record<string, unknown> | null;
  const rawTiming = raw?.timing as Record<string, unknown> | null | undefined;
  if (
    !raw ||
    typeof raw.postId !== "string" ||
    !UUID.test(raw.postId) ||
    typeof raw.caption !== "string" ||
    !rawTiming ||
    (rawTiming.kind !== "queue" &&
      (rawTiming.kind !== "pinned" || typeof rawTiming.local !== "string"))
  ) {
    return invalid("That change can't be saved. Reload the page and try again.");
  }
  try {
    const { db, ctx } = await queueContext();
    let timing: ContentTiming = { kind: "queue" };
    if (input.timing.kind === "pinned") {
      const at = localInputToUtc(input.timing.local, ctx.timezone);
      if (!at) return invalid(EDIT_MESSAGES.pinned_invalid);
      timing = { kind: "pinned", at };
    }
    const saved = await editPost(db, ctx, input.postId, { caption: input.caption.trim(), timing });
    return refreshed({
      message: savedMessage(saved.timing, saved.scheduledAt, ctx.now, ctx.timezone),
    });
  } catch (err) {
    return editFailed(err);
  }
}

/** "Post now": the post becomes due now; the scheduler's next tick publishes it. */
export async function postNowAction(postId: string): Promise<ActionResult<QueueChange>> {
  if (typeof postId !== "string" || !UUID.test(postId)) return invalid(EDIT_FAILED);
  try {
    const { db, ctx } = await queueContext();
    await postNow(db, ctx, postId);
    return refreshed({ message: POST_NOW_MESSAGE });
  } catch (err) {
    return editFailed(err);
  }
}

/** "Remove from queue" (after the inline confirm). */
export async function removePostAction(postId: string): Promise<ActionResult<QueueChange>> {
  if (typeof postId !== "string" || !UUID.test(postId)) return invalid(EDIT_FAILED);
  try {
    const { db, ctx } = await queueContext();
    const removed = await removePost(db, ctx, postId);
    return refreshed({ message: removedMessage(removed.handle, removed.timing) });
  } catch (err) {
    return editFailed(err);
  }
}

/** The account drawer's slots: add or remove one; the account's queue is re-timed. */
export async function saveSlots(input: SaveSlotsInput): Promise<ActionResult<QueueChange>> {
  const raw = input as unknown as Record<string, unknown> | null;
  if (
    !raw ||
    typeof raw.accountId !== "string" ||
    !UUID.test(raw.accountId) ||
    !Array.isArray(raw.slots) ||
    raw.slots.length > SLOTS_MAX ||
    (raw.slots as unknown[]).some((s) => typeof s !== "string")
  ) {
    return invalid("Those slots can't be saved. Reload the page and try again.");
  }
  try {
    const { db, ctx } = await queueContext();
    const saved = await saveAccountSlots(db, ctx, input.accountId, input.slots);
    return refreshed({ message: slotsMessage(saved.handle, saved.before, saved.slots) });
  } catch (err) {
    return editFailed(err);
  }
}

// ── Moving a post (BC-22) ──────────────────────────────────────────────────────────────────────

/** The browser's placement, checked; null when it isn't one. */
function parsePlacement(raw: unknown): MovePlacement | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (p.kind === "back") return { kind: "back" };
  if (p.kind === "queue") {
    if (p.after === null) return { kind: "queue", after: null };
    return typeof p.after === "string" && UUID.test(p.after)
      ? { kind: "queue", after: p.after }
      : null;
  }
  if ((p.kind === "slot" || p.kind === "pinned") && typeof p.at === "string") {
    const at = new Date(p.at);
    return Number.isNaN(at.getTime()) ? null : { kind: p.kind, at };
  }
  return null;
}

function placementInput(p: MovePlacement): MovePostInput["placement"] {
  if (p.kind === "slot" || p.kind === "pinned") return { kind: p.kind, at: p.at.toISOString() };
  return p;
}

/** A card dropped on the canvas, "Move to…" in the drawer, or the toast's Undo. */
export async function movePostAction(
  input: MovePostInput,
  undoing = false,
): Promise<ActionResult<MovedChange>> {
  const raw = input as unknown as Record<string, unknown> | null;
  const placement = parsePlacement(raw?.placement);
  if (
    !raw ||
    typeof raw.postId !== "string" ||
    !UUID.test(raw.postId) ||
    typeof raw.accountId !== "string" ||
    !UUID.test(raw.accountId) ||
    !placement
  ) {
    return invalid("That move can't be made. Reload the page and try again.");
  }
  try {
    const { db, ctx } = await queueContext();
    const target: MoveTarget = { accountId: input.accountId, placement };
    const moved = await movePost(db, ctx, input.postId, target);
    return refreshed({
      message: undoing
        ? MOVE_UNDONE_MESSAGE
        : movedMessage(moved.handle, moved.scheduledAt, ctx.now, ctx.timezone),
      undo: {
        postId: input.postId,
        accountId: moved.undo.accountId,
        placement: placementInput(moved.undo.placement),
      },
    });
  } catch (err) {
    return editFailed(err);
  }
}

// ── Failed posts (BC-20) ───────────────────────────────────────────────────────────────────────

/** "Retry now" on a failed post: retries reset, due now; the scheduler's next tick takes it. */
export async function retryPostAction(postId: string): Promise<ActionResult<QueueChange>> {
  if (typeof postId !== "string" || !UUID.test(postId)) return invalid(EDIT_FAILED);
  try {
    const { db, ctx } = await queueContext();
    await retryFailedPost(db, ctx, postId);
    return refreshed({ message: RETRY_MESSAGE });
  } catch (err) {
    return editFailed(err);
  }
}

/**
 * "Replace video" on a failed post, last step: the new video is in Storage (BC-14's upload);
 * check it again on the server, swap it in (caption and post kept) and retry.
 */
export async function replaceVideoAction(
  input: ReplaceVideoInput,
): Promise<ActionResult<QueueChange>> {
  const raw = input as unknown as Record<string, unknown> | null;
  if (
    !raw ||
    typeof raw.postId !== "string" ||
    !UUID.test(raw.postId) ||
    typeof raw.videoPath !== "string" ||
    typeof raw.fileName !== "string" ||
    (raw.thumbnailPath !== null && typeof raw.thumbnailPath !== "string")
  ) {
    return invalid("That video can't be used. Reload the page and try again.");
  }
  try {
    const { db, ctx } = await queueContext();
    if (!isUploadOf(ctx.workspaceId, input.videoPath, input.thumbnailPath)) {
      return invalid("That upload belongs to the other workspace. Upload the video again.");
    }
    const uploaded = [input.videoPath, input.thumbnailPath].filter((p): p is string => !!p);
    let result: ActionResult<QueueChange>;
    try {
      const checked = await checkStoredUpload(db, input.videoPath, input.fileName);
      if (checked.ok) {
        await replaceFailedVideo(db, ctx, input.postId, {
          ...checked.value,
          thumbnailPath: input.thumbnailPath,
        });
        result = { ok: true, value: { message: REPLACED_MESSAGE } };
      } else result = checked;
    } catch (err) {
      result = editFailed(err);
    }
    // Anything but success: the upload won't be used, so it doesn't stay in the bucket.
    if (!result.ok) {
      await removeUnusedUpload(db, ctx.workspaceId, uploaded);
      return result;
    }
    return refreshed(result.value);
  } catch (err) {
    return editFailed(err);
  }
}

/** "Remove" on a failed post (after the inline confirm). */
export async function removeFailedAction(postId: string): Promise<ActionResult<QueueChange>> {
  if (typeof postId !== "string" || !UUID.test(postId)) return invalid(EDIT_FAILED);
  try {
    const { db, ctx } = await queueContext();
    const removed = await removeFailedPost(db, ctx, postId);
    return refreshed({ message: removedFailedMessage(removed.handle) });
  } catch (err) {
    return editFailed(err);
  }
}
