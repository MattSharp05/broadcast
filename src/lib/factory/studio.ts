import "server-only";
import {
  FactoryError,
  fail,
  getProduction,
  updateProduction,
  type Db,
  type ProductionRow,
} from "@/lib/db/factory";
import { saveMedia, type NewMedia } from "@/lib/db/posts";
import type { Database, Json } from "@/lib/db/types";
import { VIDEOS_BUCKET, mediaFiles } from "@/lib/db/videos";
import { workspaceKindOf } from "@/lib/db/workspaces";
import { CAROUSEL, isCarouselFormat, parseSlides } from "@/lib/domain/carousel";
import { FAKE_INTENTS, clipIntent, fakeReply, type EventActor } from "@/lib/domain/factory/events";
import {
  applyAnswers,
  batchFromDrafts,
  frameAt,
  nextNoteNumber,
  noteError,
  type AnswerStatus,
  type NoteAnswer,
  type NoteBox,
  type NoteKind,
} from "@/lib/domain/factory/notes";
import { CAPTION_MAX, creditLines } from "@/lib/domain/factory/captions";
import { isCommercial } from "@/lib/domain/tags";
import {
  ACCOUNT_CHECKS,
  HASHTAGS_MAX,
  addHashtags,
  deliveryChecks,
  postedCaption,
} from "@/lib/domain/factory/delivery";
import {
  nextVersionNumber,
  pruneSelection,
  versionLabel,
  type VersionMadeBy,
} from "@/lib/domain/factory/versions";
import {
  parseVersionReport,
  reportColumns,
  type VersionReport,
} from "@/lib/domain/factory/reports";
import { FAKE_SLIDE_ALTS, fakeReport } from "@/lib/domain/factory/fake-outputs";
import type { SelfReview } from "@/lib/domain/routines";
import { parseRef } from "./assets";
import { finishRuns, startRun } from "./runs";
import type { EngineContext, StartOutcome } from "./engine";
import { fireRoutine } from "./runner";

/**
 * The studio (BC-36, ADR 0008): every render kept as a numbered version, the activity feed, and
 * review batches (Matthew's notes on a version, answered by the next one). Service-role client;
 * every query is scoped by the workspace id. Nothing here queues or posts.
 */

export type VersionRow = Database["public"]["Tables"]["production_versions"]["Row"];
export type BatchRow = Database["public"]["Tables"]["review_batches"]["Row"];
export type NoteRow = Database["public"]["Tables"]["review_notes"]["Row"];

/** Batches that are still waiting for their answer: one per video at a time. */
export const OPEN_BATCH = ["sent", "running"] as const;

/** Where the fake runner's versions play from in the Sandbox (public sample files). */
export function fakeProxy(number: number): string {
  return `/factory/fake/version-${((number - 1) % 3) + 1}.mp4`;
}
export const FAKE_GIT_SHA = "0000000";

function sandbox(ctx: EngineContext): boolean {
  return workspaceKindOf(ctx.workspaceId) === "sandbox";
}

/** One line in the video's activity feed. An empty intent writes nothing. */
export async function logEvent(
  ctx: EngineContext,
  productionId: string,
  e: { actor: EventActor; intent: unknown; step?: string | null; sessionUrl?: string | null },
): Promise<void> {
  const intent = clipIntent(e.intent);
  if (!intent) return;
  const { error } = await ctx.db.from("production_events").insert({
    workspace_id: ctx.workspaceId,
    production_id: productionId,
    actor: e.actor,
    step: e.step ?? null,
    intent,
    session_url: e.sessionUrl ?? null,
    // The database's clock, not the Sandbox's: the feed keeps the order things happened in.
  });
  if (error) fail("saving the activity", error);
}

/** A session's intent on a step call, with that step's session link. */
export async function logSessionIntent(
  ctx: EngineContext,
  productionId: string,
  step: string,
  intent: unknown,
): Promise<void> {
  if (!clipIntent(intent)) return;
  const [row, p] = await Promise.all([
    step === "revise"
      ? Promise.resolve({ data: null })
      : ctx.db
          .from("production_steps")
          .select("session_url")
          .eq("workspace_id", ctx.workspaceId)
          .eq("production_id", productionId)
          .eq("step", step as never)
          .maybeSingle(),
    getProduction(ctx.db, ctx.workspaceId, productionId),
  ]);
  await logEvent(ctx, productionId, {
    actor: "session",
    step,
    intent,
    sessionUrl: row.data?.session_url ?? p.session_url,
  });
}

export async function listVersions(db: Db, ws: string, productionId: string) {
  const { data, error } = await db
    .from("production_versions")
    .select("*")
    .eq("workspace_id", ws)
    .eq("production_id", productionId)
    .order("number", { ascending: false });
  if (error) fail("reading the versions", error);
  return data;
}

export interface NewVersion {
  mediaId: string | null;
  proxyPath?: string | null;
  gitSha: string;
  madeBy: VersionMadeBy;
  batchId?: string | null;
  intent?: unknown;
  durationS?: number | null;
  fps?: number | null;
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  loudnessLufs?: number | null;
  truePeakDb?: number | null;
  /** What the render's checks found, its review stills and revision log (playbook Ch 2, 6, 9). */
  report?: VersionReport | null;
  /** A routine render's own check (`review`). */
  selfReview?: SelfReview | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Adds the next numbered version. It becomes the video's version for posting unless one is
 * already posted or scheduled. Older drafts are pruned afterwards.
 */
export async function addVersion(
  ctx: EngineContext,
  productionId: string,
  v: NewVersion,
): Promise<{ id: string; number: number }> {
  const ws = ctx.workspaceId;
  let inserted: { id: string; number: number } | null = null;
  let first = false;
  // Two renders landing at once can pick the same number: the unique index refuses one; retry.
  for (let attempt = 0; attempt < 3 && !inserted; attempt++) {
    const existing = await listVersions(ctx.db, ws, productionId);
    first = existing.length === 0;
    const number = nextVersionNumber(existing);
    const { data, error } = await ctx.db
      .from("production_versions")
      .insert({
        workspace_id: ws,
        production_id: productionId,
        number,
        media_id: v.mediaId,
        proxy_path: v.proxyPath ?? null,
        git_sha: v.gitSha,
        made_by: v.madeBy,
        batch_id: v.batchId ?? null,
        intent: clipIntent(v.intent) ?? "",
        duration_s: num(v.durationS),
        fps: num(v.fps),
        width: num(v.width),
        height: num(v.height),
        bytes: num(v.bytes),
        loudness_lufs: num(v.loudnessLufs),
        true_peak_db: num(v.truePeakDb),
        ...reportFields(v),
        created_at: ctx.now.toISOString(),
      })
      .select("id, number")
      .single();
    if (!error) inserted = data;
    else if (error.code !== "23505") fail("saving the version", error);
  }
  if (!inserted) throw new FactoryError("version_race", "Two versions arrived at once. Try again.");

  const p = await getProduction(ctx.db, ws, productionId);
  if (v.mediaId && !(await hasActivePost(ctx.db, ws, p.post_id))) {
    // A render from before versions existed has no row to prune: it goes now, as it used to.
    if (first && p.media_id && p.media_id !== v.mediaId) {
      const old = await mediaPaths(ctx.db, ws, p.media_id);
      await updateProduction(ctx.db, ws, productionId, { media_id: v.mediaId });
      for (const path of old) await removeFile(ctx.db, ws, path);
      await ctx.db.from("media_assets").delete().eq("workspace_id", ws).eq("id", p.media_id);
    } else {
      await updateProduction(ctx.db, ws, productionId, { media_id: v.mediaId });
    }
  }
  await pruneVersions(ctx, productionId);
  return inserted;
}

/** The report columns of a new version (set at insert: versions never change after). */
function reportFields(v: NewVersion) {
  if (!v.report) return { self_review: (v.selfReview ?? null) as unknown as Json };
  const c = reportColumns(v.report);
  return {
    qa: c.qa as unknown as Json,
    visual_score: c.visual_score as unknown as Json,
    stills: c.stills as unknown as NonNullable<Json>,
    contact_sheet_path: c.contact_sheet_path,
    revisions: c.revisions as unknown as Json,
    self_review: (v.selfReview ?? null) as unknown as Json,
  };
}

/** Removes a stored file given as a storage ref, a videos-bucket path, or a public URL (kept). */
async function removeFile(db: Db, ws: string, value: string | null): Promise<void> {
  if (!value) return;
  let bucket = VIDEOS_BUCKET;
  let path = value;
  if (value.startsWith("storage:")) {
    const ref = parseRef(value, ws);
    if (!ref) return;
    bucket = ref.bucket;
    path = ref.path;
  } else if (!value.startsWith(`${ws}/`)) {
    return; // A sample file or a URL: nothing of ours to delete.
  }
  // Best effort: a file that's already gone is fine.
  await db.storage.from(bucket).remove([path]);
}

/**
 * Storage policy (ADR 0008, `pruneSelection`): posted and chosen versions keep everything, the
 * newest other keeps its full file, the newest 3 others keep their proxy; the rest are cleared.
 */
export async function pruneVersions(ctx: EngineContext, productionId: string): Promise<number[]> {
  const ws = ctx.workspaceId;
  const [versions, p] = await Promise.all([
    listVersions(ctx.db, ws, productionId),
    getProduction(ctx.db, ws, productionId),
  ]);
  const mediaIds = versions.map((v) => v.media_id).filter((m): m is string => Boolean(m));
  const posted = new Set<string>();
  if (mediaIds.length) {
    const { data, error } = await ctx.db
      .from("posts")
      .select("media_id")
      .eq("workspace_id", ws)
      .in("media_id", mediaIds);
    if (error) fail("reading the posts", error);
    for (const r of data) if (r.media_id) posted.add(r.media_id);
  }
  const actions = pruneSelection(
    versions.map((v) => ({
      id: v.id,
      number: v.number,
      mediaId: v.media_id,
      proxyPath: v.proxy_path,
      posted: v.media_id !== null && posted.has(v.media_id),
      chosen: v.media_id !== null && v.media_id === p.media_id,
    })),
  );
  const pruned: number[] = [];
  for (const a of actions) {
    const v = versions.find((x) => x.id === a.id);
    if (!v) continue;
    const media = a.media && v.media_id ? await mediaPaths(ctx.db, ws, v.media_id) : [];
    const { error } = await ctx.db
      .from("production_versions")
      .update({
        pruned_at: v.pruned_at ?? ctx.now.toISOString(),
        ...(a.media ? { media_id: null } : {}),
        ...(a.proxy ? { proxy_path: null } : {}),
      })
      .eq("workspace_id", ws)
      .eq("id", v.id);
    if (error) fail("pruning a version", error);
    if (a.proxy) await removeFile(ctx.db, ws, v.proxy_path);
    if (a.media && v.media_id) {
      for (const path of media) await removeFile(ctx.db, ws, path);
      await ctx.db.from("media_assets").delete().eq("workspace_id", ws).eq("id", v.media_id);
    }
    pruned.push(v.number);
  }
  if (pruned.length) {
    await logEvent(ctx, productionId, {
      actor: "system",
      intent: `Cleared older drafts to save space: ${pruned.map(versionLabel).join(", ")} (each can be rebuilt from its git sha).`,
    });
  }
  return pruned;
}

/** Every stored file of a media row: the video, or each of a carousel's slides. */
async function mediaPaths(db: Db, ws: string, mediaId: string): Promise<string[]> {
  const { data } = await db
    .from("media_assets")
    .select("storage_path, slides")
    .eq("workspace_id", ws)
    .eq("id", mediaId)
    .maybeSingle();
  return data ? mediaFiles(data.storage_path, data.slides) : [];
}

export async function openBatch(db: Db, ws: string, productionId: string) {
  const { data, error } = await db
    .from("review_batches")
    .select("*")
    .eq("workspace_id", ws)
    .eq("production_id", productionId)
    .in("status", [...OPEN_BATCH])
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail("reading the open batch", error);
  return data;
}

export async function getVersion(db: Db, ws: string, productionId: string, versionId: string) {
  const { data, error } = await db
    .from("production_versions")
    .select("*")
    .eq("workspace_id", ws)
    .eq("production_id", productionId)
    .eq("id", versionId)
    .maybeSingle();
  if (error) fail("reading the version", error);
  if (!data) throw new FactoryError("not_found", "That version isn't part of this video.");
  return data;
}

export async function notesOfBatch(db: Db, ws: string, batchId: string): Promise<NoteRow[]> {
  const { data, error } = await db
    .from("review_notes")
    .select("*")
    .eq("workspace_id", ws)
    .eq("batch_id", batchId)
    .order("number");
  if (error) fail("reading the batch's notes", error);
  return data;
}

/**
 * Send notes: the version's draft notes become one batch, and a session is started with
 * STEP=revise and BATCH=<id> (the fake runner answers at once in the Sandbox). One open batch per
 * video at a time.
 */
export async function sendNotes(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
): Promise<StartOutcome & { batchId: string }> {
  const ws = ctx.workspaceId;
  const version = await getVersion(ctx.db, ws, productionId, versionId);
  if (await openBatch(ctx.db, ws, productionId)) {
    throw new FactoryError(
      "batch_open",
      "A batch of notes is already with Claude. Wait for its answer before sending more.",
    );
  }
  const { data: drafts, error: draftsError } = await ctx.db
    .from("review_notes")
    .select("id, status")
    .eq("workspace_id", ws)
    .eq("version_id", version.id)
    .eq("status", "draft");
  if (draftsError) fail("reading the draft notes", draftsError);
  const picked = batchFromDrafts(drafts.map((d) => ({ id: d.id, status: "draft" as const })));
  if (!picked.ok) throw new FactoryError("no_drafts", picked.error);

  const { data: batch, error } = await ctx.db
    .from("review_batches")
    .insert({
      workspace_id: ws,
      production_id: productionId,
      version_id: version.id,
      status: "sent",
      sent_at: ctx.now.toISOString(),
    })
    .select("*")
    .single();
  if (error) {
    // The partial unique index (if any) or a race: another batch just opened.
    if (error.code === "23505")
      throw new FactoryError("batch_open", "A batch of notes is already with Claude.");
    fail("saving the batch", error);
  }
  // Anything that fails from here puts the notes back to drafts, so they can be sent again.
  const rollback = async () => {
    await ctx.db
      .from("review_batches")
      .update({ status: "failed" })
      .eq("workspace_id", ws)
      .eq("id", batch.id);
    const { error: undoError } = await ctx.db
      .from("review_notes")
      .update({ status: "draft", batch_id: null })
      .eq("workspace_id", ws)
      .in("id", picked.noteIds);
    if (undoError) console.error("Putting the notes back to drafts failed:", undoError.message);
    await finishRuns(ctx, productionId, "revise", "failed");
  };
  try {
    return await startBatch(
      ctx,
      productionId,
      batch,
      version.number,
      picked.noteIds.length,
      rollback,
    );
  } catch (err) {
    await rollback();
    throw err;
  }
}

async function startBatch(
  ctx: EngineContext,
  productionId: string,
  batch: BatchRow,
  versionNumber: number,
  n: number,
  rollback: () => Promise<void>,
): Promise<StartOutcome & { batchId: string }> {
  const ws = ctx.workspaceId;
  const { error: notesError } = await ctx.db
    .from("review_notes")
    .update({ status: "sent", batch_id: batch.id })
    .eq("workspace_id", ws)
    .eq("version_id", batch.version_id)
    .eq("status", "draft");
  if (notesError) fail("sending the notes", notesError);
  await logEvent(ctx, productionId, {
    actor: "matthew",
    step: "revise",
    intent: `Sent ${n} ${n === 1 ? "note" : "notes"} on ${versionLabel(versionNumber)}.`,
  });
  await startRun(
    ctx,
    productionId,
    "revise",
    "revise",
    `${n} ${n === 1 ? "note" : "notes"} on ${versionLabel(versionNumber)}`,
  );

  if (sandbox(ctx)) {
    await fakeRevise(ctx, productionId, batch);
    return { kind: "fake", batchId: batch.id };
  }

  const { mintFactoryToken } = await import("./engine");
  const token = await mintFactoryToken(ctx, productionId);
  const { configuredAppOrigin } = await import("@/lib/app-url");
  const appUrl = ctx.appUrl ?? configuredAppOrigin() ?? "http://localhost:3000";
  const result = await fireRoutine({
    productionId,
    step: "revise",
    appUrl,
    token,
    note: null,
    batchId: batch.id,
  });
  if (result.kind === "session") {
    await ctx.db
      .from("review_batches")
      .update({ status: "running", session_id: result.sessionId, session_url: result.sessionUrl })
      .eq("workspace_id", ws)
      .eq("id", batch.id);
    await logEvent(ctx, productionId, {
      actor: "system",
      step: "revise",
      intent: "Session started on the notes.",
      sessionUrl: result.sessionUrl,
    });
    return { kind: "session", sessionUrl: result.sessionUrl, batchId: batch.id };
  }
  if (result.kind === "manual") return { ...result, batchId: batch.id };
  // Nothing started: the batch failed and its notes go back to drafts, to send again.
  await rollback();
  return { kind: "error", message: result.message, batchId: batch.id };
}

/** A batch a session answers: its sent notes, checked against the answers before anything is saved. */
export interface PreparedRevision {
  batch: BatchRow;
  updates: { noteId: string; status: AnswerStatus; reply: string }[];
}

/**
 * Checks a revise session's batch and answers. Throws FactoryError `wrong_batch` (another video's
 * batch, or none), `batch_closed` (already answered or failed) or `answers_incomplete` (with every
 * problem in the message).
 */
export async function prepareRevision(
  ctx: EngineContext,
  productionId: string,
  batchId: string,
  answers: NoteAnswer[],
): Promise<PreparedRevision> {
  const ws = ctx.workspaceId;
  const { data: batch, error } = await ctx.db
    .from("review_batches")
    .select("*")
    .eq("workspace_id", ws)
    .eq("id", batchId)
    .maybeSingle();
  if (error) fail("reading the batch", error);
  if (batch?.production_id !== productionId) {
    throw new FactoryError("wrong_batch", "That batch belongs to another video.");
  }
  if (!OPEN_BATCH.includes(batch.status as (typeof OPEN_BATCH)[number])) {
    throw new FactoryError("batch_closed", `That batch is ${batch.status}, not open.`);
  }
  const notes = await notesOfBatch(ctx.db, ws, batch.id);
  const checked = applyAnswers(
    notes.filter((n) => n.status === "sent").map((n) => ({ id: n.id, number: n.number })),
    answers,
  );
  if (!checked.ok) throw new FactoryError("answers_incomplete", checked.errors.join(" "));
  return { batch, updates: checked.updates };
}

/** Saves the answering version, each note's verdict and reply, and closes the batch. */
export async function applyRevision(
  ctx: EngineContext,
  productionId: string,
  prepared: PreparedRevision,
  version: Omit<NewVersion, "madeBy" | "batchId">,
): Promise<{ id: string; number: number }> {
  const ws = ctx.workspaceId;
  // Read before the new version prunes anything.
  await copyRecipe(ctx, prepared.batch.version_id, version.mediaId);
  // Close the batch first, only if it is still open: a retried or doubled call answers it once.
  const { data: closed, error: closeError } = await ctx.db
    .from("review_batches")
    .update({ status: "answered" })
    .eq("workspace_id", ws)
    .eq("id", prepared.batch.id)
    .in("status", [...OPEN_BATCH])
    .select("id");
  if (closeError) fail("closing the batch", closeError);
  if (!closed.length) throw new FactoryError("batch_closed", "That batch was already answered.");
  let created: { id: string; number: number };
  try {
    created = await addVersion(ctx, productionId, {
      ...version,
      madeBy: "revise",
      batchId: prepared.batch.id,
    });
  } catch (err) {
    await ctx.db
      .from("review_batches")
      .update({ status: prepared.batch.status })
      .eq("workspace_id", ws)
      .eq("id", prepared.batch.id);
    throw err;
  }
  for (const u of prepared.updates) {
    const { error } = await ctx.db
      .from("review_notes")
      .update({ status: u.status, reply: u.reply, answered_in_version: created.id })
      .eq("workspace_id", ws)
      .eq("id", u.noteId);
    if (error) fail("saving an answer", error);
  }
  const { error } = await ctx.db
    .from("review_batches")
    .update({ answered_by_version: created.id })
    .eq("workspace_id", ws)
    .eq("id", prepared.batch.id);
  if (error) fail("closing the batch", error);
  await finishRuns(ctx, productionId, "revise", "done");
  await logEvent(ctx, productionId, {
    actor: "session",
    step: "revise",
    intent: version.intent ?? `Answered the notes in ${versionLabel(created.number)}.`,
    sessionUrl: prepared.batch.session_url,
  });
  return created;
}

/** A revised version keeps the recipe of the version its notes were on (style, voice, music…). */
async function copyRecipe(ctx: EngineContext, fromVersionId: string, mediaId: string | null) {
  if (!mediaId) return;
  const ws = ctx.workspaceId;
  const { data: from } = await ctx.db
    .from("production_versions")
    .select("media_id")
    .eq("workspace_id", ws)
    .eq("id", fromVersionId)
    .maybeSingle();
  const recipe = from?.media_id
    ? (
        await ctx.db
          .from("media_assets")
          .select("recipe")
          .eq("workspace_id", ws)
          .eq("id", from.media_id)
          .maybeSingle()
      ).data?.recipe
    : null;
  if (!recipe) return;
  const { error } = await ctx.db
    .from("media_assets")
    .update({ recipe })
    .eq("workspace_id", ws)
    .eq("id", mediaId);
  if (error) fail("saving the recipe", error);
}

/** The fake runner's revise: a new version at once (the previous file), a canned reply per note. */
async function fakeRevise(ctx: EngineContext, productionId: string, batch: BatchRow) {
  const ws = ctx.workspaceId;
  await logEvent(ctx, productionId, {
    actor: "session",
    step: "revise",
    intent: FAKE_INTENTS.revise,
  });
  const notes = await notesOfBatch(ctx.db, ws, batch.id);
  const prepared = await prepareRevision(
    ctx,
    productionId,
    batch.id,
    notes.map((n) => ({ noteId: n.id, status: "answered", reply: fakeReply(n.number, n.text) })),
  );
  const prev = await getVersion(ctx.db, ws, productionId, batch.version_id);
  const versions = await listVersions(ctx.db, ws, productionId);
  const number = nextVersionNumber(versions);
  const carousel = isCarouselFormat((await getProduction(ctx.db, ws, productionId)).format);
  const media = await fakeVersionMedia(ctx, productionId, number, prev, carousel);
  await applyRevision(ctx, productionId, prepared, {
    mediaId: media,
    proxyPath: carousel ? null : fakeProxy(number),
    gitSha: FAKE_GIT_SHA,
    intent: `Answered ${notes.length} ${notes.length === 1 ? "note" : "notes"} in ${versionLabel(number)}.`,
    durationS: prev.duration_s,
    fps: carousel ? null : (prev.fps ?? 30),
    width: prev.width,
    height: prev.height,
    bytes: prev.bytes,
    loudnessLufs: prev.loudness_lufs,
    truePeakDb: prev.true_peak_db,
    report: (() => {
      const r = parseVersionReport(fakeReport(1, { carousel }));
      return r.ok ? r.value : null;
    })(),
  });
}

/** Sample slides for the Sandbox's fake runner: shown from public files, never read by a platform. */
export function fakeSlides(ws: string, productionId: string, number: number): NewMedia {
  const slides = FAKE_SLIDE_ALTS.map((alt, i) => ({
    path: `/factory/fake/still-${(i % 4) + 1}.svg`,
    width: CAROUSEL.width,
    height: CAROUSEL.height,
    bytes: 400_000,
    alt,
  }));
  return {
    storagePath: `${ws}/slides/factory-${productionId}-v${number}-01.jpg`,
    thumbnailPath: slides[0]?.path ?? null,
    durationS: null,
    width: CAROUSEL.width,
    height: CAROUSEL.height,
    bytes: slides.reduce((n, s) => n + s.bytes, 0),
    slides,
  };
}

/** A media row for a fake version (Sandbox: the file is never read). */
export async function fakeVersionMedia(
  ctx: EngineContext,
  productionId: string,
  number: number,
  like: Pick<VersionRow, "duration_s" | "width" | "height" | "bytes"> | null,
  carousel = false,
): Promise<string> {
  if (carousel)
    return saveMedia(ctx.db, ctx.workspaceId, fakeSlides(ctx.workspaceId, productionId, number));
  const { data, error } = await ctx.db
    .from("media_assets")
    .insert({
      workspace_id: ctx.workspaceId,
      storage_path: `${ctx.workspaceId}/videos/factory-${productionId}-v${number}.mp4`,
      duration_s: like?.duration_s ?? 60,
      width: like?.width ?? 1080,
      height: like?.height ?? 1920,
      bytes: like?.bytes ?? 12_000_000,
    })
    .select("id")
    .single();
  if (error) fail("saving the fake version", error);
  return data.id;
}

// ───────────────────────────── notes (the Versions tab, BC-37) ─────────────────────────────

export interface NoteDraft {
  kind: NoteKind;
  tS: number | null;
  box: NoteBox | null;
  text: string;
  cropPath: string | null;
}

async function getNote(db: Db, ws: string, productionId: string, noteId: string) {
  const { data, error } = await db
    .from("review_notes")
    .select("*")
    .eq("workspace_id", ws)
    .eq("production_id", productionId)
    .eq("id", noteId)
    .maybeSingle();
  if (error) fail("reading the note", error);
  if (!data) throw new FactoryError("not_found", "That note isn't on this video.");
  return data;
}

/** A draft note on a version, numbered after the version's last note (numbers stay stable). */
export async function addNote(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  draft: NoteDraft,
): Promise<{ id: string; number: number }> {
  const ws = ctx.workspaceId;
  const version = await getVersion(ctx.db, ws, productionId, versionId);
  const tS = draft.kind === "general" ? null : draft.tS;
  const box = draft.kind === "region" ? draft.box : null;
  const problem = noteError({ kind: draft.kind, text: draft.text, tS, box }, version.duration_s);
  if (problem) throw new FactoryError("bad_note", problem);
  if (
    draft.cropPath &&
    !draft.cropPath.startsWith(`storage:factory/${ws}/${productionId}/notes/`)
  ) {
    throw new FactoryError("bad_crop", "That frame image isn't this video's.");
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: existing, error: readError } = await ctx.db
      .from("review_notes")
      .select("number")
      .eq("workspace_id", ws)
      .eq("version_id", version.id);
    if (readError) fail("reading the notes", readError);
    const number = nextNoteNumber(existing);
    const { data, error } = await ctx.db
      .from("review_notes")
      .insert({
        workspace_id: ws,
        production_id: productionId,
        version_id: version.id,
        number,
        kind: draft.kind,
        t_s: tS,
        frame: tS === null ? null : frameAt(tS, version.fps ?? 30),
        box: box as unknown as Json,
        text: draft.text.trim(),
        crop_path: draft.cropPath,
      })
      .select("id, number")
      .single();
    if (!error) return data;
    if (error.code !== "23505") fail("saving the note", error);
  }
  throw new FactoryError("note_race", "Two notes arrived at once. Try again.");
}

async function draftNote(ctx: EngineContext, productionId: string, noteId: string) {
  const note = await getNote(ctx.db, ctx.workspaceId, productionId, noteId);
  if (note.status !== "draft") {
    throw new FactoryError("sent", "This note was sent to Claude, so it can't be changed now.");
  }
  return note;
}

export async function editNote(
  ctx: EngineContext,
  productionId: string,
  noteId: string,
  text: string,
): Promise<void> {
  const note = await draftNote(ctx, productionId, noteId);
  const problem = noteError({
    kind: note.kind as NoteKind,
    text,
    tS: note.t_s,
    box: note.box as NoteBox | null,
  });
  if (problem) throw new FactoryError("bad_note", problem);
  const { data, error } = await ctx.db
    .from("review_notes")
    .update({ text: text.trim() })
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", note.id)
    .eq("status", "draft")
    .select("id");
  if (error) fail("saving the note", error);
  if (!data.length)
    throw new FactoryError("sent", "This note was just sent, so it can't be changed.");
}

export async function deleteNote(
  ctx: EngineContext,
  productionId: string,
  noteId: string,
): Promise<void> {
  const note = await draftNote(ctx, productionId, noteId);
  const { data, error } = await ctx.db
    .from("review_notes")
    .delete()
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", note.id)
    .eq("status", "draft")
    .select("id");
  if (error) fail("deleting the note", error);
  if (!data.length)
    throw new FactoryError("sent", "This note was just sent, so it can't be deleted.");
  await removeFile(ctx.db, ctx.workspaceId, note.crop_path);
}

/** Matthew is happy with the answer. */
export async function resolveNote(
  ctx: EngineContext,
  productionId: string,
  noteId: string,
): Promise<void> {
  const note = await getNote(ctx.db, ctx.workspaceId, productionId, noteId);
  if (note.status !== "answered" && note.status !== "not_changed") {
    throw new FactoryError("not_answered", "Only an answered note can be resolved.");
  }
  const { error } = await ctx.db
    .from("review_notes")
    .update({ status: "resolved" })
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", note.id);
  if (error) fail("resolving the note", error);
}

/** Not happy: the same note again, as a new draft on the version that answered it. */
export async function reopenNote(
  ctx: EngineContext,
  productionId: string,
  noteId: string,
): Promise<{ id: string; number: number }> {
  const note = await getNote(ctx.db, ctx.workspaceId, productionId, noteId);
  if ((note.status !== "answered" && note.status !== "not_changed") || !note.answered_in_version) {
    throw new FactoryError("not_answered", "Only an answered note can be reopened, once.");
  }
  // The original is settled (resolved) as its copy opens, so it can't be reopened twice.
  const { data: settled, error: settleError } = await ctx.db
    .from("review_notes")
    .update({ status: "resolved" })
    .eq("workspace_id", ctx.workspaceId)
    .eq("id", note.id)
    .in("status", ["answered", "not_changed"])
    .select("id");
  if (settleError) fail("reopening the note", settleError);
  if (!settled.length) throw new FactoryError("not_answered", "That note was already reopened.");
  const target = await getVersion(ctx.db, ctx.workspaceId, productionId, note.answered_in_version);
  return addNote(ctx, productionId, target.id, {
    kind: note.kind as NoteKind,
    tS: note.kind === "general" ? null : Math.min(note.t_s ?? 0, target.duration_s ?? Infinity),
    box: (note.box as NoteBox | null) ?? null,
    text: note.text,
    cropPath: null,
  });
}

// ───────────────────────────── delivery packs (Ready to post, BC-39) ─────────────────────────────

/** Where a version's cover lives: next to the videos, so the scheduler can sign it for Instagram. */
export function coverPathFor(workspaceId: string, versionId: string): string {
  return `${workspaceId}/covers/${versionId}.jpg`;
}

async function upsertPack(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  patch: Partial<Database["public"]["Tables"]["delivery_packs"]["Insert"]>,
): Promise<void> {
  const ws = ctx.workspaceId;
  const { data: existing, error: readError } = await ctx.db
    .from("delivery_packs")
    .select("id")
    .eq("workspace_id", ws)
    .eq("version_id", versionId)
    .maybeSingle();
  if (readError) fail("reading the pack", readError);
  // Any change unmarks it: the checks are run again on Mark ready.
  const row = { ...patch, ready_at: null };
  if (existing) {
    const { error } = await ctx.db
      .from("delivery_packs")
      .update(row)
      .eq("workspace_id", ws)
      .eq("id", existing.id);
    if (error) fail("saving the pack", error);
    return;
  }
  const p = await getProduction(ctx.db, ws, productionId);
  // Two first saves at once (cover and caption): the unique version_id makes the later one update.
  const { error } = await ctx.db.from("delivery_packs").upsert(
    {
      workspace_id: ws,
      production_id: productionId,
      version_id: versionId,
      caption: p.caption ?? "",
      ...row,
    },
    { onConflict: "version_id", ignoreDuplicates: false },
  );
  if (error) fail("saving the pack", error);
}

/** The video's post still counts (queued, posting or posted): not removed from the queue. */
export async function hasActivePost(db: Db, ws: string, postId: string | null): Promise<boolean> {
  if (!postId) return false;
  const { data, error } = await db
    .from("posts")
    .select("status")
    .eq("workspace_id", ws)
    .eq("id", postId)
    .maybeSingle();
  if (error) fail("reading the post", error);
  return Boolean(data && data.status !== "removed");
}

/** A queued video's pack is what was queued: it can't change until the post is removed. */
async function refuseWhenQueued(ctx: EngineContext, productionId: string) {
  const p = await getProduction(ctx.db, ctx.workspaceId, productionId);
  if (await hasActivePost(ctx.db, ctx.workspaceId, p.post_id)) {
    throw new FactoryError(
      "scheduled",
      "This video is already queued. Remove the post first to change what goes out.",
    );
  }
  return p;
}

/** The cover frame Matthew picked (already uploaded to coverPathFor). */
export async function saveCover(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  tS: number,
): Promise<void> {
  const ws = ctx.workspaceId;
  await refuseWhenQueued(ctx, productionId);
  const version = await getVersion(ctx.db, ws, productionId, versionId);
  const path = coverPathFor(ws, version.id);
  await upsertPack(ctx, productionId, version.id, {
    cover_path: path,
    cover_t_s: Math.max(0, Math.round(tS * 1000) / 1000),
  });
  if (version.media_id) {
    const { error } = await ctx.db
      .from("media_assets")
      .update({ cover_path: path })
      .eq("workspace_id", ws)
      .eq("id", version.media_id);
    if (error) fail("saving the cover", error);
  }
}

export async function savePack(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  input: { caption: string; hashtags: string[] },
): Promise<void> {
  const p = await refuseWhenQueued(ctx, productionId);
  const version = await getVersion(ctx.db, ctx.workspaceId, productionId, versionId);
  if (input.caption.length > CAPTION_MAX) {
    throw new FactoryError(
      "caption_too_long",
      `The caption is ${input.caption.length} characters. Instagram allows ${CAPTION_MAX}.`,
    );
  }
  const hashtags = addHashtags([], input.hashtags.join(" "));
  if (hashtags.length > HASHTAGS_MAX) {
    throw new FactoryError("hashtags", `Instagram allows ${HASHTAGS_MAX} hashtags.`);
  }
  await upsertPack(ctx, productionId, version.id, { caption: input.caption, hashtags });
  // Scheduling queues the video's media with its caption: for the version chosen for posting,
  // that caption is the pack's, hashtags included (BC-43 schedules from the pack itself).
  if (version.media_id && version.media_id === p.media_id) {
    await updateProduction(ctx.db, ctx.workspaceId, productionId, {
      caption: postedCaption(input.caption, hashtags),
    });
  }
}

/**
 * Every credit line a video's caption must carry (music, voice, avatar, imagery the render
 * reported). Shared by the page and Mark ready; a failed read throws rather than dropping a credit.
 */
export async function videoCredits(
  db: Db,
  ws: string,
  p: Pick<ProductionRow, "id" | "use_avatar" | "voice_key" | "music_key">,
): Promise<string[]> {
  const [render, voice, music] = await Promise.all([
    db
      .from("production_steps")
      .select("output")
      .eq("workspace_id", ws)
      .eq("production_id", p.id)
      .eq("step", "render")
      .maybeSingle(),
    p.voice_key
      ? db.from("factory_voices").select("credit").eq("key", p.voice_key).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    p.music_key
      ? db.from("factory_music").select("credit, licence").eq("key", p.music_key).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [render, voice, music]) if (r.error) fail("reading the credits", r.error);
  const imagery = (render.data?.output as { imagery_credits?: unknown } | null)?.imagery_credits;
  return creditLines({
    musicCredit: music.data?.credit ?? null,
    musicLicence: music.data?.licence ?? null,
    voiceCredit: voice.data?.credit ?? null,
    avatar: p.use_avatar,
    imagery: Array.isArray(imagery)
      ? imagery.filter((c): c is string => typeof c === "string")
      : [],
  });
}

/** Everything the checks need for one version, read on the server. */
export async function packChecks(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  opts: { coverOptional?: boolean; accountId?: string | null } = {},
) {
  const ws = ctx.workspaceId;
  const version = await getVersion(ctx.db, ws, productionId, versionId);
  const p = await getProduction(ctx.db, ws, productionId);
  // The video's account, or the one it is about to be scheduled on (Ready to post's Schedule).
  const accountId = p.account_id ?? opts.accountId ?? null;
  const [pack, credits, account] = await Promise.all([
    ctx.db
      .from("delivery_packs")
      .select("*")
      .eq("workspace_id", ws)
      .eq("version_id", version.id)
      .maybeSingle(),
    videoCredits(ctx.db, ws, p),
    accountId
      ? ctx.db
          .from("social_accounts")
          .select("platform, tags, ai_label_done, ai_bio_done")
          .eq("workspace_id", ws)
          .eq("id", accountId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (pack.error) fail("reading the pack", pack.error);
  if (account.error) fail("reading the account", account.error);
  const caption = pack.data?.caption ?? p.caption ?? "";
  const hashtags = pack.data?.hashtags ?? [];
  const media = version.media_id
    ? await ctx.db
        .from("media_assets")
        .select("slides")
        .eq("workspace_id", ws)
        .eq("id", version.media_id)
        .maybeSingle()
    : null;
  if (media?.error) fail("reading the version's file", media.error);
  const slides = parseSlides(media?.data?.slides);
  const checks = deliveryChecks({
    slides,
    width: version.width ?? 0,
    height: version.height ?? 0,
    durationS: version.duration_s ?? 0,
    bytes: version.bytes ?? 0,
    loudnessLufs: version.loudness_lufs,
    truePeakDb: version.true_peak_db,
    caption,
    credits,
    hashtags,
    avatar: p.use_avatar,
    aiFlag: p.use_avatar,
    platform: account.data?.platform ?? null,
    aiDisclosure: account.data
      ? { label: account.data.ai_label_done, bio: account.data.ai_bio_done }
      : undefined,
    commercial: account.data ? isCommercial(account.data.tags) : undefined,
    // Left out (no cover check) when a routine posts without one: Instagram picks a frame.
    coverChosen:
      // A carousel's cover is its first image.
      slides || (opts.coverOptional && !pack.data?.cover_path)
        ? undefined
        : Boolean(pack.data?.cover_path),
  });
  return { version, production: p, pack: pack.data, caption, hashtags, checks };
}

/** Mark ready: only when every check passes. Writes the manifest; posting stays Matthew's click. */
export async function markReady(
  ctx: EngineContext,
  productionId: string,
  versionId: string,
  opts: { actor?: EventActor; coverOptional?: boolean; accountId?: string | null } = {},
): Promise<void> {
  const ws = ctx.workspaceId;
  const { version, pack, caption, hashtags, checks } = await packChecks(
    ctx,
    productionId,
    versionId,
    { coverOptional: opts.coverOptional, accountId: opts.accountId },
  );
  const failing = checks.filter((c) => !c.ok);
  if (!pack || failing.length) {
    throw new FactoryError(
      // Only the account can fix these (a new render can't): routines don't redo for them.
      failing.some((c) => ACCOUNT_CHECKS.includes(c.key)) ? "account_not_ready" : "not_ready",
      failing.length ? failing.map((c) => c.message).join(" ") : "Pick a cover first.",
    );
  }
  const recipe = version.media_id
    ? ((
        await ctx.db
          .from("media_assets")
          .select("recipe")
          .eq("workspace_id", ws)
          .eq("id", version.media_id)
          .maybeSingle()
      ).data?.recipe ?? null)
    : null;
  const { error } = await ctx.db
    .from("delivery_packs")
    .update({
      checks: checks as unknown as NonNullable<Json>,
      manifest: {
        version: version.number,
        git_sha: version.git_sha,
        recipe,
        cover: { path: pack.cover_path, t_s: pack.cover_t_s },
        caption,
        hashtags,
        posted_caption: postedCaption(caption, hashtags),
        checks,
      } as unknown as NonNullable<Json>,
      ready_at: new Date().toISOString(),
    })
    .eq("workspace_id", ws)
    .eq("id", pack.id);
  if (error) fail("marking the pack ready", error);
  await logEvent(ctx, productionId, {
    actor: opts.actor ?? "matthew",
    intent: `Marked ${versionLabel(version.number)} ready to post.`,
  });
}
