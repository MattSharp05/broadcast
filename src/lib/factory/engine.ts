import "server-only";
import { brandOfAccount } from "@/lib/db/brands";
import { defaultVoice, recipeBrand } from "@/lib/domain/factory/brand";
import { configuredAppOrigin } from "@/lib/app-url";
import {
  FactoryError,
  avatarCap,
  avatarGeneration,
  fail,
  getAvatar,
  getProduction,
  getSteps,
  loadFactorySettings,
  spendSoFar,
  updateProduction,
  updateStep,
  type Db,
  type ProductionRow,
  type StepRow,
} from "@/lib/db/factory";
import { saveMedia } from "@/lib/db/posts";
import type { Json } from "@/lib/db/types";
import { workspaceKindOf } from "@/lib/db/workspaces";
import { isCarouselFormat, type ContentFormat } from "@/lib/domain/carousel";
import { capsFor, checkBudget } from "@/lib/domain/factory/budget";
import { creditLines, draftCaptions } from "@/lib/domain/factory/captions";
import {
  FAKE_SLOTS,
  fakeOutput,
  type QuoteOutput,
  type RenderOutput,
  type ScriptOutput,
} from "@/lib/domain/factory/fake-outputs";
import { resolveFaceModel } from "@/lib/domain/factory/models";
import { buildRecipe } from "@/lib/domain/factory/recipe";
import { reworkStep, type ReworkTarget } from "@/lib/domain/factory/rework";
import {
  decideCheckpoint,
  modeFor,
  nextStep,
  parseModes,
  productionStatus,
  stepsFor,
  type FactoryStep,
  type ProductionStatus,
} from "@/lib/domain/factory/steps";
import { FAKE_INTENTS } from "@/lib/domain/factory/events";
import { nextVersionNumber } from "@/lib/domain/factory/versions";
import { parseVersionReport } from "@/lib/domain/factory/reports";
import { parseReview } from "@/lib/domain/routines";
import { submitFaceJob } from "./gen";
import { finishRuns, startRun } from "./runs";
import { fireRoutine, type FireResult } from "./runner";
import { FAKE_GIT_SHA, addVersion, fakeProxy, fakeSlides, listVersions, logEvent } from "./studio";

/**
 * The production engine: starts steps, records checkpoints, applies "Wait for me" / "Autopilot",
 * approves and reruns. Used by the dashboard (server actions), the factory API (sessions) and
 * the fake runner. Service-role client; every query is scoped by the workspace id.
 */

export interface EngineContext {
  db: Db;
  workspaceId: string;
  now: Date;
  /** Origin sessions call back (APP_URL); the request's origin when unset. */
  appUrl?: string;
}

export type StartOutcome =
  | { kind: "fake" }
  | { kind: "session"; sessionUrl: string }
  | { kind: "manual"; prompt: string; reason: string }
  | { kind: "error"; message: string };

function sandbox(ctx: EngineContext): boolean {
  return workspaceKindOf(ctx.workspaceId) === "sandbox";
}

/** Everything a production needs before its first step can run; the message says what's missing. */
export function missingForStart(p: ProductionRow): string | null {
  if (!p.idea.trim()) return "Write the idea first.";
  if (!p.style && !p.compare_styles) return "Pick a style, or compare styles.";
  if (p.use_avatar && !p.avatar_id) return "Pick an avatar, or switch the UGC avatar off.";
  // An image carousel has no sound (ADR 0014).
  if (isCarouselFormat(p.format)) return null;
  if (!p.voice_key) return "Pick a voice.";
  if (p.use_avatar && isMusicOnly(p.voice_key)) return NO_VOICE_WITH_AVATAR;
  if (!p.music_key) return "Pick a music track.";
  return null;
}

export async function createProduction(
  ctx: EngineContext,
  input: {
    idea?: string;
    title?: string;
    remakeOf?: string | null;
    accountId?: string | null;
    format?: ContentFormat;
  },
): Promise<string> {
  let base: Partial<ProductionRow> = {};
  if (input.remakeOf) {
    const src = await getProduction(ctx.db, ctx.workspaceId, input.remakeOf);
    // A remake keeps the idea and the style; wording, hook, voice and look are made new.
    base = {
      idea: src.idea,
      style: src.style,
      music_key: src.music_key,
      title: src.title,
      format: src.format,
    };
  }
  const brand = await brandOfAccount(ctx.db, ctx.workspaceId, input.accountId ?? null);
  const { data, error } = await ctx.db
    .from("productions")
    .insert({
      workspace_id: ctx.workspaceId,
      format: input.format ?? base.format ?? "video",
      idea: input.idea ?? base.idea ?? "",
      title: input.title ?? (base.title ? `${base.title} (remake)` : ""),
      style: base.style ?? null,
      // No style yet: the style step shows the same beat in 2–3 styles to pick from (BC-41).
      compare_styles: !base.style,
      music_key: base.music_key ?? null,
      // The account's brand voice, unless one is picked later (ADR 0011).
      voice_key: defaultVoice(null, brand),
      remake_of: input.remakeOf ?? null,
      account_id: input.accountId ?? null,
    })
    .select("id")
    .single();
  if (error) fail("creating the video", error);
  return data.id;
}

export async function startProduction(ctx: EngineContext, id: string): Promise<StartOutcome> {
  const p = await getProduction(ctx.db, ctx.workspaceId, id);
  if (p.status !== "draft") throw new FactoryError("started", "This video has already started.");
  const missing = missingForStart(p);
  if (missing) throw new FactoryError("incomplete", missing);

  let avatarVersion: number | null = null;
  if (p.use_avatar && p.avatar_id) {
    const avatar = await getAvatar(ctx.db, ctx.workspaceId, p.avatar_id);
    if (!avatar || avatar.current_version < 1) {
      throw new FactoryError(
        "avatar_draft",
        "That avatar has no saved version yet. Finish it in the Avatar studio.",
      );
    }
    avatarVersion = avatar.current_version;
  }

  const rows = stepsFor(p.use_avatar).map((step) => ({
    workspace_id: ctx.workspaceId,
    production_id: id,
    step,
  }));
  const { error } = await ctx.db.from("production_steps").upsert(rows);
  if (error) fail("creating the steps", error);
  await updateProduction(ctx.db, ctx.workspaceId, id, {
    status: "running",
    avatar_version: avatarVersion,
    project_slug: p.project_slug ?? slugFor(p),
  });
  return fireStep(ctx, id, "idea", null);
}

function slugFor(p: ProductionRow): string {
  const base = (p.title || p.idea)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "video"}-${p.id.slice(0, 6)}`;
}

export { mintFactoryToken } from "./tokens";
import { mintFactoryToken } from "./tokens";
import { isMusicOnly, NO_VOICE_WITH_AVATAR } from "@/lib/domain/factory/voice";

/** Runs one step: the fake runner in the Sandbox, else a routine fire (or a prompt to paste). */
export async function fireStep(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  note: string | null,
): Promise<StartOutcome> {
  const ws = ctx.workspaceId;
  const steps = await getSteps(ctx.db, ws, id);
  const row = steps.find((s) => s.step === step);
  if (!row) throw new FactoryError("no_step", "That step isn't part of this video.");
  await updateStep(ctx.db, ws, id, step, {
    status: "running",
    progress: 0,
    message: note ? `Redo: ${note}` : null,
    attempt: row.attempt + 1,
    started_at: ctx.now.toISOString(),
    finished_at: null,
  });
  await startRun(ctx, id, step, row.attempt === 0 ? "first" : "redo", note);
  await refreshStatus(ctx, id);

  if (sandbox(ctx)) {
    await runFake(ctx, id, step, row.attempt);
    return { kind: "fake" };
  }

  const token = await mintFactoryToken(ctx, id);
  const appUrl = ctx.appUrl ?? configuredAppOrigin() ?? "http://localhost:3000";
  // A routine's video (ADR 0009): one session runs every step, from the first.
  const p = await getProduction(ctx.db, ws, id);
  const whole = p.run_mode === "one_session" && step === "idea" && !note;
  const result: FireResult = await fireRoutine({
    productionId: id,
    step: whole ? "all" : step,
    appUrl,
    token,
    note,
  });
  if (result.kind === "session") {
    await updateStep(ctx.db, ws, id, step, {
      session_id: result.sessionId,
      session_url: result.sessionUrl,
      message: "A Claude session is working on this.",
    });
    await updateProduction(ctx.db, ws, id, {
      session_id: result.sessionId,
      session_url: result.sessionUrl,
    });
    return { kind: "session", sessionUrl: result.sessionUrl };
  }
  if (result.kind === "manual") {
    await updateStep(ctx.db, ws, id, step, {
      message: "Waiting for a Claude session. Copy the prompt into a new session on video-editor.",
    });
    return result;
  }
  await updateStep(ctx.db, ws, id, step, { status: "failed", message: result.message });
  await finishRuns(ctx, id, step, "failed");
  await refreshStatus(ctx, id);
  return result;
}

/** The fake runner: what a session would post, at once (Sandbox, scenarios, e2e). */
async function runFake(ctx: EngineContext, id: string, step: FactoryStep, attempt: number) {
  const p = await getProduction(ctx.db, ctx.workspaceId, id);
  const faceModel = await faceModelFor(ctx, p);
  const script = p.script as { version?: number } | null;
  const carousel = isCarouselFormat(p.format);
  const output = fakeOutput(step, {
    format: carousel ? "carousel" : "video",
    idea: p.idea,
    style: p.style,
    compare: p.compare_styles ? p.style_candidates : null,
    useAvatar: p.use_avatar,
    faceModel,
    scriptVersion: script?.version ?? 0,
    attempt,
  });
  if (step === "render" && p.use_avatar) {
    // The avatar clips go through the real proxy logic (fake provider): kept clips are reused.
    for (const s of FAKE_SLOTS) {
      try {
        await submitFaceJob(
          { db: ctx.db, workspaceId: ctx.workspaceId, sandbox: true, now: ctx.now },
          {
            productionId: id,
            slot: s.slot,
            model: faceModel,
            // Changes with every render (new audio after a voice rework), like gen_face.py's key.
            idempotencyKey: `fake:${id}:${s.slot}:render${attempt + 1}`,
            image: "fake://master.png",
            audio: `fake://audio-${attempt + 1}.wav`,
            seconds: s.seconds,
          },
        );
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await updateStep(ctx.db, ctx.workspaceId, id, step, { status: "failed", message });
        await finishRuns(ctx, id, step, "failed");
        await refreshStatus(ctx, id);
        return;
      }
    }
  }
  await logEvent(ctx, id, { actor: "session", step, intent: FAKE_INTENTS[step] });
  const out = output as unknown as Record<string, Json>;
  if (step === "render") {
    const number = nextVersionNumber(await listVersions(ctx.db, ctx.workspaceId, id));
    out.git_sha = FAKE_GIT_SHA;
    if (!carousel) {
      out.proxy = fakeProxy(number);
      out.fps = 30;
      out.loudness_lufs = -14;
      out.true_peak_db = -1.5;
    }
  }
  await recordCheckpoint(ctx, id, step, out);
}

export async function faceModelFor(ctx: EngineContext, p: ProductionRow): Promise<string> {
  const settings = await loadFactorySettings(ctx.db, ctx.workspaceId);
  const avatar = p.avatar_id ? await getAvatar(ctx.db, ctx.workspaceId, p.avatar_id) : null;
  let account: string | null = null;
  if (p.account_id) {
    const { data } = await ctx.db
      .from("social_accounts")
      .select("face_model")
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", p.account_id)
      .maybeSingle();
    account = data?.face_model ?? null;
  }
  return resolveFaceModel({
    video: p.face_model,
    avatar: avatarGeneration(avatar).faceModel,
    account,
    workspaceDefault: settings.defaultFaceModel,
    enabled: [...settings.enabledModels, "placeholder"],
  }).key;
}

export async function recordProgress(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  progress: number,
  message: string | null,
): Promise<void> {
  await updateStep(ctx.db, ctx.workspaceId, id, step, {
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    message,
  });
}

/**
 * A step's output arrived (from a session or the fake runner). It waits for Matthew, or is
 * approved at once on autopilot (a paid step only when its quote fits under the caps).
 */
export async function recordCheckpoint(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  output: Json,
  extra: { mediaId?: string | null; intent?: unknown; madeBy?: "render" | "import" } = {},
): Promise<void> {
  const ws = ctx.workspaceId;
  const p = await getProduction(ctx.db, ws, id);
  const out = (output ?? {}) as Record<string, unknown>;

  if (step === "idea" && !p.title && typeof out.title === "string") {
    await updateProduction(ctx.db, ws, id, { title: out.title.slice(0, 120) });
  }
  if (step === "visuals") {
    const { replaceBoard } = await import("./board");
    // A scene rework reruns visuals with the note "Redo: scene s3: …": only that scene's cards change.
    const row = (await getSteps(ctx.db, ws, id)).find((s) => s.step === "visuals");
    const scene = /^Redo: scene (\S+?):/.exec(row?.message ?? "")?.[1] ?? null;
    await replaceBoard(ctx, id, out, p.script, scene);
  }
  if (step === "script") {
    const s = out as unknown as ScriptOutput;
    await updateProduction(ctx.db, ws, id, {
      script: {
        version: s.version,
        hook: s.hook,
        hook_technique: typeof s.hook_technique === "string" ? s.hook_technique.slice(0, 60) : null,
        visual_hook: typeof s.visual_hook === "string" ? s.visual_hook.slice(0, 60) : null,
        promise: typeof s.promise === "string" ? s.promise.slice(0, 60) : null,
        structure: typeof s.structure === "string" ? s.structure.slice(0, 60) : null,
        lines: s.lines,
      } as unknown as Json,
    });
  }
  if (step === "render") {
    const mediaId = extra.mediaId ?? (sandbox(ctx) ? await fakeMedia(ctx, p) : null);
    if (mediaId) {
      await attachRender(ctx, p, mediaId, out);
      out.media_id = mediaId;
      // Every render is kept as the next numbered version (ADR 0008); older drafts are pruned.
      const media = await ctx.db
        .from("media_assets")
        .select("duration_s, width, height, bytes")
        .eq("workspace_id", ws)
        .eq("id", mediaId)
        .single();
      if (media.error) fail("reading the render", media.error);
      const n = (k: string) => (typeof out[k] === "number" ? out[k] : null);
      const version = await addVersion(ctx, id, {
        mediaId,
        proxyPath: typeof out.proxy === "string" ? out.proxy : null,
        gitSha: typeof out.git_sha === "string" && out.git_sha.trim() ? out.git_sha.trim() : "",
        madeBy: extra.madeBy ?? "render",
        intent: extra.intent ?? out.intent,
        durationS: media.data.duration_s,
        fps: n("fps"),
        width: media.data.width,
        height: media.data.height,
        bytes: media.data.bytes,
        loudnessLufs: n("loudness_lufs"),
        truePeakDb: n("true_peak_db"),
        // The checkpoint route refuses a malformed report; here a bad one is simply left out.
        report: (() => {
          const r = parseVersionReport(out);
          return r.ok ? r.value : null;
        })(),
        selfReview: parseReview(out.review),
      });
      out.version_id = version.id;
      out.version = version.number;
    }
  }

  await updateStep(ctx.db, ws, id, step, {
    status: "waiting",
    progress: 100,
    output: out as NonNullable<Json>,
    finished_at: ctx.now.toISOString(),
    message: null,
  });
  await finishRuns(ctx, id, step, "done");

  const settings = await loadFactorySettings(ctx.db, ws);
  const mode = modeFor(step, parseModes(p.step_modes), settings.stepModes);
  let quoteUsd: number | undefined;
  let remainingUsd: number | undefined;
  if (step === "face_quote") {
    quoteUsd = (out as unknown as Partial<QuoteOutput>).quote?.totalUsd ?? 0;
    const avatar = p.avatar_id ? await getAvatar(ctx.db, ws, p.avatar_id) : null;
    const spend = await spendSoFar(ctx.db, ws, id, ctx.now);
    remainingUsd = checkBudget(0, spend, capsFor(settings.caps, avatarCap(avatar))).remainingUsd;
  }
  const decision = decideCheckpoint({ step, mode, quoteUsd, remainingUsd });
  // Compared styles wait for Matthew's pick even on autopilot: there is no style to go on with.
  const unpicked = step === "style" && p.compare_styles && !p.style;
  if (decision.approve && !unpicked) {
    await approveStep(ctx, id, step, { auto: true });
    return;
  }
  if (!decision.approve && decision.reason === "over_cap") {
    await updateStep(ctx.db, ws, id, step, { message: decision.message });
  }
  await refreshStatus(ctx, id);
}

async function fakeMedia(ctx: EngineContext, p: ProductionRow): Promise<string> {
  if (isCarouselFormat(p.format)) {
    const number = nextVersionNumber(await listVersions(ctx.db, ctx.workspaceId, p.id));
    return saveMedia(ctx.db, ctx.workspaceId, fakeSlides(ctx.workspaceId, p.id, number));
  }
  const steps = await getSteps(ctx.db, ctx.workspaceId, p.id);
  const attempt = steps.find((s) => s.step === "render")?.attempt ?? 1;
  const { data, error } = await ctx.db
    .from("media_assets")
    .insert({
      workspace_id: ctx.workspaceId,
      storage_path: `${ctx.workspaceId}/videos/factory-${p.id}-r${attempt}.mp4`,
      duration_s: 60,
      width: 1080,
      height: 1920,
      bytes: 12_000_000,
    })
    .select("id")
    .single();
  if (error) fail("saving the fake render", error);
  return data.id;
}

/** Links the render to the video, writes its recipe, and drafts captions with the credits. */
async function attachRender(
  ctx: EngineContext,
  p: ProductionRow,
  mediaId: string,
  render: Partial<RenderOutput>,
): Promise<void> {
  const ws = ctx.workspaceId;
  const [avatar, voice, music, spend, brand] = await Promise.all([
    p.avatar_id ? getAvatar(ctx.db, ws, p.avatar_id) : Promise.resolve(null),
    p.voice_key
      ? ctx.db.from("factory_voices").select("key, credit").eq("key", p.voice_key).maybeSingle()
      : Promise.resolve({ data: null }),
    p.music_key
      ? ctx.db
          .from("factory_music")
          .select("key, credit, licence")
          .eq("key", p.music_key)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    spendSoFar(ctx.db, ws, p.id, ctx.now),
    brandOfAccount(ctx.db, ws, p.account_id),
  ]);
  const script = p.script as {
    version?: number;
    hook?: string;
    hook_technique?: string | null;
    visual_hook?: string | null;
    structure?: string | null;
  } | null;
  const recipe = buildRecipe({
    productionId: p.id,
    style: p.style,
    avatarName: p.use_avatar ? (avatar?.name ?? null) : null,
    avatarVersion: p.avatar_version,
    faceModel: p.use_avatar ? await faceModelFor(ctx, p) : null,
    faceShare: render.face_share ?? null,
    voice: p.voice_key,
    music: p.music_key,
    hook: script?.hook ?? null,
    hookTechnique: script?.hook_technique ?? null,
    visualHook: script?.visual_hook ?? null,
    structure: script?.structure ?? null,
    scriptVersion: script?.version ?? null,
    series: null,
    costUsd: spend.videoUsd,
    brand: recipeBrand(brand),
  });
  const { error } = await ctx.db
    .from("media_assets")
    .update({ recipe: recipe as unknown as Json })
    .eq("workspace_id", ws)
    .eq("id", mediaId);
  if (error) fail("saving the recipe", error);

  const credits = creditLines({
    musicCredit: music.data?.credit ?? null,
    musicLicence: music.data?.licence ?? null,
    voiceCredit: voice.data?.credit ?? null,
    avatar: p.use_avatar,
    imagery: render.imagery_credits ?? [],
  });
  const options =
    Array.isArray(p.caption_options) && p.caption_options.length
      ? p.caption_options
      : draftCaptions({ title: p.title, idea: p.idea, hook: script?.hook ?? null, credits });
  // media_id (the version for posting) is set by addVersion, unless a version is already posted.
  await updateProduction(ctx.db, ws, p.id, {
    caption_options: options,
    caption: p.caption ?? (typeof options[0] === "string" ? options[0] : null),
  });
}

export async function approveStep(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  opts: { auto?: boolean } = {},
): Promise<StartOutcome | null> {
  const ws = ctx.workspaceId;
  const p = await getProduction(ctx.db, ws, id);
  const steps = await getSteps(ctx.db, ws, id);
  const row = steps.find((s) => s.step === step);
  if (row?.status !== "waiting") {
    throw new FactoryError("not_waiting", "That step isn't waiting for approval.");
  }
  if (step === "style" && !p.style) {
    throw new FactoryError(
      "no_style",
      "Pick one of the styles first: Use this style under the frame you want.",
    );
  }
  if (step === "face_quote" && !opts.auto) {
    // Approving pays: check the quote against the caps first.
    const quote = (row.output as unknown as Partial<QuoteOutput>).quote?.totalUsd ?? 0;
    const settings = await loadFactorySettings(ctx.db, ws);
    const avatar = p.avatar_id ? await getAvatar(ctx.db, ws, p.avatar_id) : null;
    const spend = await spendSoFar(ctx.db, ws, id, ctx.now);
    const check = checkBudget(quote, spend, capsFor(settings.caps, avatarCap(avatar)));
    if (!check.ok) {
      throw new FactoryError(
        "budget",
        `The quote ($${quote.toFixed(2)}) is over what is left under the ${check.which === "video" ? "per-video" : "monthly"} cap ($${check.remainingUsd.toFixed(2)}). Raise the cap in Settings or pick a cheaper model.`,
      );
    }
  }
  await updateStep(ctx.db, ws, id, step, {
    status: "approved",
    message: opts.auto ? "Approved on autopilot." : null,
  });
  if (step === "visuals") {
    const { markBoardApproved } = await import("./board");
    await markBoardApproved(ctx, id);
  }
  const next = nextStep(step, p.use_avatar);
  if (next) {
    const nextRow = steps.find((s) => s.step === next);
    if (nextRow && nextRow.status !== "approved") {
      // One session runs the whole video: it goes straight on with the next step (no new fire).
      if (p.run_mode === "one_session" && opts.auto && !sandbox(ctx)) {
        await updateStep(ctx.db, ws, id, next, {
          status: "running",
          progress: 0,
          message: "The video's session goes on with this step.",
          attempt: nextRow.attempt + 1,
          started_at: ctx.now.toISOString(),
          finished_at: null,
          session_id: p.session_id,
          session_url: p.session_url,
        });
        await startRun(ctx, id, next, nextRow.attempt === 0 ? "first" : "redo", null);
        await refreshStatus(ctx, id);
        return { kind: "session", sessionUrl: p.session_url ?? "" };
      }
      return fireStep(ctx, id, next, null);
    }
  }
  await refreshStatus(ctx, id);
  return null;
}

/** Reruns a step (rejected or reworked) and resets the steps after it. */
export async function redoFrom(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  note: string | null,
): Promise<StartOutcome> {
  const ws = ctx.workspaceId;
  const p = await getProduction(ctx.db, ws, id);
  if (p.status === "scheduled") {
    throw new FactoryError(
      "scheduled",
      "This video is already queued. Remove the post first, or remake it.",
    );
  }
  // A redo runs in its own session, and every step after it too.
  if (p.run_mode === "one_session") {
    await updateProduction(ctx.db, ws, id, { run_mode: "per_step" });
  }
  const order = stepsFor(p.use_avatar);
  const later = order.slice(order.indexOf(step) + 1);
  if (later.length) {
    const { error } = await ctx.db
      .from("production_steps")
      .update({ status: "pending", progress: 0, message: null })
      .eq("workspace_id", ws)
      .eq("production_id", id)
      .in("step", later);
    if (error) fail("resetting the later steps", error);
  }
  return fireStep(ctx, id, step, note);
}

export interface ReworkRequest {
  target: ReworkTarget;
  ref: string | null;
  note: string;
  quoteUsd: number;
}

/**
 * Records what to redo and reruns the step it needs. A caption rework only changes the page.
 * Only an avatar-slot rework pays again, and only for that slot.
 */
export async function requestRework(
  ctx: EngineContext,
  id: string,
  req: ReworkRequest,
): Promise<StartOutcome | null> {
  const ws = ctx.workspaceId;
  const p = await getProduction(ctx.db, ws, id);
  if (req.target === "avatar_slot" && !p.use_avatar) {
    throw new FactoryError("no_avatar", "This video has no avatar slots.");
  }
  const { error } = await ctx.db.from("production_reworks").insert({
    workspace_id: ws,
    production_id: id,
    target: req.target,
    ref: req.ref,
    note: req.note,
    quote_usd: req.target === "avatar_slot" ? req.quoteUsd : 0,
    status: req.target === "caption" ? "done" : "running",
  });
  if (error) fail("saving the rework", error);
  const step = reworkStep(req.target);
  if (!step) return null;
  const note = [labelFor(req), req.note].filter(Boolean).join(": ");
  const outcome = await redoFrom(ctx, id, step, note);
  // Non-avatar reworks are done once their step has rerun; avatar-slot ones when the clip is made.
  if (req.target !== "avatar_slot") {
    await ctx.db
      .from("production_reworks")
      .update({ status: "done" })
      .eq("workspace_id", ws)
      .eq("production_id", id)
      .neq("target", "avatar_slot")
      .eq("status", "running");
  }
  return outcome;
}

function labelFor(req: ReworkRequest): string {
  const what = {
    script_line: "script line",
    scene: "scene",
    voice: "voice",
    music: "music",
    caption: "caption",
    avatar_slot: "avatar slot",
  }[req.target];
  return req.ref ? `${what} ${req.ref}` : what;
}

export async function failStep(
  ctx: EngineContext,
  id: string,
  step: FactoryStep,
  message: string,
): Promise<void> {
  await updateStep(ctx.db, ctx.workspaceId, id, step, {
    status: "failed",
    message: message.slice(0, 1000),
    finished_at: ctx.now.toISOString(),
  });
  await finishRuns(ctx, id, step, "failed");
  await refreshStatus(ctx, id);
}

export async function refreshStatus(ctx: EngineContext, id: string): Promise<ProductionStatus> {
  const p = await getProduction(ctx.db, ctx.workspaceId, id);
  const steps: StepRow[] = await getSteps(ctx.db, ctx.workspaceId, id);
  const status = productionStatus(
    steps.map((s) => ({ step: s.step, status: s.status })),
    p.status === "draft" && steps.length > 0 ? "running" : p.status,
  );
  if (status !== p.status) await updateProduction(ctx.db, ctx.workspaceId, id, { status });
  return status;
}
