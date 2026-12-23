import { NextResponse, type NextRequest } from "next/server";
import { FactoryError } from "@/lib/db/factory";
import type { NoteAnswer } from "@/lib/domain/factory/notes";
import {
  parseVersionReport,
  parseVisualScore,
  visualScoreDisagreement,
} from "@/lib/domain/factory/reports";
import { getProduction, getSteps } from "@/lib/db/factory";
import { isCarouselFormat } from "@/lib/domain/carousel";
import type { Json } from "@/lib/db/types";
import { recordCheckpoint } from "@/lib/factory/engine";
import { isImportSteps } from "@/lib/factory/import";
import {
  applyRevision,
  listVersions,
  logEvent,
  logSessionIntent,
  prepareRevision,
} from "@/lib/factory/studio";
import { apiError, errorResponse, factoryRequest, type FactoryRequest } from "../../shared";
import { checkProxy, discardMedia, storeRender, storeSlides } from "../../uploads";

export const dynamic = "force-dynamic";

const STATUS: Record<string, number> = {
  wrong_batch: 403,
  batch_closed: 409,
  answers_incomplete: 422,
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * POST /api/factory/{id}/versions (docs/factory-api.md → Versions and revise): a revise session's
 * new version, answering every note of its batch. The answers are checked before anything is
 * stored; the upload is checked like a render. Never queued here.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await factoryRequest(request, id, { body: true });
  if (!req.ok) return req.response;
  const { ctx, body } = req.value;
  const report = parseVersionReport(body);
  if (!report.ok) return apiError(422, "bad_report", report.error);

  if (body.batch_id === undefined || body.batch_id === null) return importVersion(id, req.value);
  if (typeof body.batch_id !== "string" || !body.batch_id)
    return apiError(422, "bad_batch", "batch_id is the BATCH= line you were started with.");
  if (typeof body.git_sha !== "string" || !body.git_sha.trim())
    return apiError(
      422,
      "missing_git_sha",
      "git_sha is required: send `git rev-parse HEAD` after committing the film.",
    );
  if (!Array.isArray(body.answers))
    return apiError(
      422,
      "answers_incomplete",
      "answers must list one {note_id, verdict, reply} per note in the batch.",
    );
  const answers: NoteAnswer[] = body.answers.map((a: unknown) => {
    const o = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    return {
      noteId: typeof o.note_id === "string" ? o.note_id : "",
      status: typeof o.verdict === "string" ? o.verdict : "",
      reply: typeof o.reply === "string" ? o.reply : "",
    };
  });

  try {
    const prepared = await prepareRevision(ctx, id, body.batch_id, answers);
    if (body.proxy !== undefined && body.proxy !== null) {
      const proxyError = await checkProxy(ctx, id, body.proxy);
      if (proxyError) return proxyError;
    }
    const carousel = isCarouselFormat((await getProduction(ctx.db, ctx.workspaceId, id)).format);
    const stored = carousel
      ? await storeSlides(ctx, id, body.slides)
      : await storeRender(ctx, id, body.upload);
    if (!stored.ok) return stored.response;
    const { bytes, mediaId } = stored.value;
    const file = "info" in stored.value ? stored.value.info : { ...stored.value, durationS: null };
    const created = await applyRevision(ctx, id, prepared, {
      mediaId,
      proxyPath: typeof body.proxy === "string" ? body.proxy : null,
      gitSha: body.git_sha.trim(),
      intent: body.intent,
      durationS: file.durationS === null ? null : Math.round(file.durationS * 1000) / 1000,
      fps: num(body.fps),
      width: file.width,
      height: file.height,
      bytes,
      loudnessLufs: num(body.loudness_lufs),
      truePeakDb: num(body.true_peak_db),
      report: report.value,
    }).catch(async (err: unknown) => {
      // Nothing points at the stored render: drop its row (the session can upload again).
      await discardMedia(ctx, mediaId);
      throw err;
    });
    const flag = visualScoreDisagreement(report.value.visualScore);
    if (flag) await logEvent(ctx, id, { actor: "system", step: "revise", intent: flag });
    return NextResponse.json({ version: created.id, number: created.number }, { status: 201 });
  } catch (err) {
    if (err instanceof FactoryError && STATUS[err.code])
      return apiError(STATUS[err.code] ?? 409, err.code, err.message);
    return errorResponse(err);
  }
}

/**
 * No batch: an imported project's v1 (made_by import). Only for imported videos (every step
 * skipped but the render), and only while that render waits for it.
 */
async function importVersion(id: string, req: FactoryRequest) {
  const { ctx, body } = req;
  try {
    const steps = await getSteps(ctx.db, ctx.workspaceId, id);
    if (!isImportSteps(steps))
      return apiError(422, "bad_batch", "batch_id is the BATCH= line you were started with.");
    const render = steps.find((s) => s.step === "render");
    const versions = await listVersions(ctx.db, ctx.workspaceId, id);
    // Import brings v1 only; anything later answers a batch of notes.
    if (versions.length || (render?.status !== "running" && render?.status !== "failed"))
      return apiError(
        422,
        "bad_batch",
        "This video's v1 is in: a new version answers a batch (send its BATCH= line as batch_id).",
      );
    if (typeof body.git_sha !== "string" || !body.git_sha.trim())
      return apiError(
        422,
        "missing_git_sha",
        "git_sha is required: send `git rev-parse HEAD` of the project's film.",
      );
    if (body.proxy !== undefined && body.proxy !== null) {
      const proxyError = await checkProxy(ctx, id, body.proxy);
      if (proxyError) return proxyError;
    }
    const stored = await storeRender(ctx, id, body.upload);
    if (!stored.ok) return stored.response;
    try {
      await recordCheckpoint(
        ctx,
        id,
        "render",
        {
          upload: body.upload as Json,
          proxy: typeof body.proxy === "string" ? body.proxy : null,
          git_sha: body.git_sha.trim(),
          fps: num(body.fps),
          loudness_lufs: num(body.loudness_lufs),
          true_peak_db: num(body.true_peak_db),
          duration_s: Math.round(stored.value.info.durationS * 1000) / 1000,
          face_share: null,
          imagery_credits: Array.isArray(body.imagery_credits)
            ? (body.imagery_credits as Json)
            : [],
          // The version report, as sent (recordCheckpoint parses it).
          qa: (body.qa ?? null) as Json,
          visual_score: (body.visual_score ?? null) as Json,
          stills: (body.stills ?? null) as Json,
          contact_sheet: (body.contact_sheet ?? null) as Json,
          revisions: (body.revisions ?? null) as Json,
        },
        { mediaId: stored.value.mediaId, intent: body.intent, madeBy: "import" },
      );
    } catch (err) {
      // Nothing points at the stored render: drop its row (the session can post again).
      await ctx.db
        .from("media_assets")
        .delete()
        .eq("workspace_id", ctx.workspaceId)
        .eq("id", stored.value.mediaId);
      throw err;
    }
    await logSessionIntent(ctx, id, "render", body.intent);
    const flag = visualScoreDisagreement(parseVisualScore(body.visual_score));
    if (flag) await logEvent(ctx, id, { actor: "system", step: "render", intent: flag });
    const [v] = await listVersions(ctx.db, ctx.workspaceId, id);
    return NextResponse.json({ version: v?.id ?? null, number: v?.number ?? 1 }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
