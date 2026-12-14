import "server-only";
import { configuredAppOrigin } from "@/lib/app-url";
import { getBrand, saveBrand, type BrandRecord } from "@/lib/db/brands";
import { FactoryError, fail, type Db } from "@/lib/db/factory";
import type { Database, Json } from "@/lib/db/types";
import { workspaceKindOf } from "@/lib/db/workspaces";
import {
  COLOR_ROLE_JOBS,
  MIN_GRAPHIC_CONTRAST,
  MIN_TEXT_CONTRAST,
  TREATMENTS,
  TYPEFACES,
  GRAPHIC_ROLES,
  TEXT_ROLES,
  NEVER_ITEM_MAX,
  NEVER_LIST_MAX,
  SIGNATURE_MAX,
  TREATMENT_MAX,
} from "@/lib/domain/brand-kit";
import {
  IDEA_MAX,
  MAX_OPTIONS,
  MIN_OPTIONS,
  NOTE_MAX,
  SETUP_STEPS,
  STEP_ASKS,
  activeStep,
  nextStep,
  optionFiles,
  optionPatch,
  parseOptions,
  storedOptions,
  type OptionIssue,
  type SetupOption,
  type SetupStatus,
  type SetupStep,
} from "@/lib/domain/brand-setup";
import { PLATFORM_LIMITS, PROFILE_PLATFORMS } from "@/lib/domain/profile-kit";
import { STYLE_PACKS } from "@/lib/domain/factory/styles";
import { fireBrandSetup } from "@/lib/factory/runner";
import { mintBrandToken } from "@/lib/factory/tokens";
import { fakeOptions } from "./fake-setup";

/**
 * The guided brand set-up (ADR 0011, BC-50). Each step fires a Claude Code session through the
 * factory's routine trigger with a brand-scoped token; the session posts options, Matthew picks
 * one and the pick is written into the brand at once. In the Sandbox the fake runner
 * (fake-setup.ts) posts canned options straight away. Nothing here touches a platform.
 */

export const BRANDS_BUCKET = "brands";

export interface SetupCtx {
  db: Db;
  workspaceId: string;
  appUrl?: string;
}

export interface StepRow {
  step: SetupStep;
  status: SetupStatus;
  options: SetupOption[];
  picked: SetupOption | null;
  note: string | null;
  message: string | null;
  attempt: number;
  sessionUrl: string | null;
}

const STEP_COLUMNS = "step, status, options, picked, note, message, attempt, session_url";

export async function getSteps(db: Db, workspaceId: string, brandId: string): Promise<StepRow[]> {
  const { data, error } = await db
    .from("brand_setup_steps")
    .select(STEP_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("brand_id", brandId);
  if (error) fail("reading the set-up steps", error);
  const rows = data.map((r): StepRow => ({
    step: r.step,
    status: r.status,
    options: storedOptions(r.options),
    picked: (r.picked as SetupOption | null) ?? null,
    note: r.note,
    message: r.message,
    attempt: r.attempt,
    sessionUrl: r.session_url,
  }));
  return rows.sort((a, b) => SETUP_STEPS.indexOf(a.step) - SETUP_STEPS.indexOf(b.step));
}

async function brandOrThrow(ctx: SetupCtx, brandId: string): Promise<BrandRecord> {
  const brand = await getBrand(ctx.db, ctx.workspaceId, brandId);
  if (!brand) throw new FactoryError("not_found", "That brand no longer exists.");
  return brand;
}

async function stepOrThrow(ctx: SetupCtx, brandId: string, step: SetupStep): Promise<StepRow> {
  const row = (await getSteps(ctx.db, ctx.workspaceId, brandId)).find((s) => s.step === step);
  if (!row) throw new FactoryError("not_started", "The set-up hasn't started for this brand.");
  return row;
}

async function updateStep(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  patch: Database["public"]["Tables"]["brand_setup_steps"]["Update"],
  onlyIf?: readonly SetupStatus[],
): Promise<boolean> {
  let q = ctx.db
    .from("brand_setup_steps")
    .update(patch)
    .eq("workspace_id", ctx.workspaceId)
    .eq("brand_id", brandId)
    .eq("step", step);
  if (onlyIf) q = q.in("status", onlyIf);
  const { data, error } = await q.select("id");
  if (error) fail("saving the set-up step", error);
  return data.length > 0;
}

async function voiceKeys(db: Db): Promise<string[]> {
  const { data, error } = await db
    .from("factory_voices")
    .select("key")
    .neq("kind", "clone")
    .order("sort");
  if (error) fail("reading the voices", error);
  return data.map((v) => v.key);
}

export type SetupStart =
  | { kind: "fake" }
  | { kind: "session"; sessionUrl: string }
  | { kind: "manual"; prompt: string; reason: string }
  | { kind: "error"; message: string }
  | { kind: "done" };

/** Starts the set-up: saves the idea, creates the steps and runs the first one not approved. */
export async function startSetup(
  ctx: SetupCtx,
  brandId: string,
  idea: string,
): Promise<SetupStart> {
  const text = idea.trim();
  if (!text) throw new FactoryError("no_idea", "Write the brand idea first: what is it about?");
  if (text.length > IDEA_MAX)
    throw new FactoryError("too_long", `Keep the idea to ${IDEA_MAX} characters.`);
  await brandOrThrow(ctx, brandId);
  const steps = await getSteps(ctx.db, ctx.workspaceId, brandId);
  if (activeStep(steps)?.status === "running")
    throw new FactoryError("running", "A set-up step is already running.");
  const saved = await saveBrand(ctx.db, ctx.workspaceId, brandId, { idea: text });
  if (!saved.ok) throw new FactoryError("not_found", "That brand no longer exists.");
  const { error } = await ctx.db.from("brand_setup_steps").upsert(
    SETUP_STEPS.map((step) => ({ workspace_id: ctx.workspaceId, brand_id: brandId, step })),
    { onConflict: "brand_id,step", ignoreDuplicates: true },
  );
  if (error) fail("creating the set-up steps", error);
  const waiting = activeStep(steps);
  if (waiting) return { kind: "done" };
  const next = nextStep(await getSteps(ctx.db, ctx.workspaceId, brandId));
  if (!next) return { kind: "done" };
  return fireStep(ctx, brandId, next, null);
}

/** Runs one step: a session (or the fake runner in the Sandbox) works on it, attempt + 1. */
export async function fireStep(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  note: string | null,
): Promise<SetupStart> {
  const row = await stepOrThrow(ctx, brandId, step);
  const cleanNote = note?.trim() ? note.trim().slice(0, NOTE_MAX) : null;
  const attempt = row.attempt + 1;
  const claimed = await updateStep(
    ctx,
    brandId,
    step,
    {
      status: "running",
      attempt,
      note: cleanNote,
      options: [],
      picked: row.status === "approved" ? (row.picked as unknown as Json) : null,
      message: "A Claude session is drawing the options.",
      session_url: null,
    },
    ["pending", "waiting", "failed", "approved"],
  );
  if (!claimed) throw new FactoryError("running", "This step is already running.");

  if (workspaceKindOf(ctx.workspaceId) === "sandbox") {
    const brand = await brandOrThrow(ctx, brandId);
    const fake = fakeOptions(step, {
      brandId,
      name: brand.name,
      idea: brand.idea,
      kit: brand.kit,
      voiceKeys: await voiceKeys(ctx.db),
      attempt,
    });
    for (const f of fake.files) {
      const up = await ctx.db.storage
        .from(BRANDS_BUCKET)
        .upload(f.path, new Blob([f.body], { type: f.contentType }), {
          upsert: true,
          contentType: f.contentType,
        });
      if (up.error) fail("saving a logo", up.error);
    }
    const res = await saveOptions(ctx, brandId, step, fake.options);
    if (!res.ok) throw new Error(`Fake set-up options failed: ${JSON.stringify(res.issues)}`);
    return { kind: "fake" };
  }

  const token = await mintBrandToken(ctx, brandId);
  const appUrl = ctx.appUrl ?? configuredAppOrigin() ?? "http://localhost:3000";
  const result = await fireBrandSetup({ brandId, step, appUrl, token, note: cleanNote });
  if (result.kind === "session") {
    await updateStep(ctx, brandId, step, { session_url: result.sessionUrl });
    return { kind: "session", sessionUrl: result.sessionUrl };
  }
  if (result.kind === "manual") {
    await updateStep(ctx, brandId, step, {
      message: "Waiting for a session. Paste the prompt into a new session on video-editor.",
    });
    return result;
  }
  await updateStep(ctx, brandId, step, { status: "failed", message: result.message });
  return result;
}

export type OptionsResult = { ok: true } | { ok: false; issues: OptionIssue[] };

/** A session's options for the running step: checked, then shown to Matthew. */
export async function saveOptions(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  raw: unknown,
): Promise<OptionsResult> {
  const row = await stepOrThrow(ctx, brandId, step);
  if (row.status !== "running")
    throw new FactoryError(
      "not_running",
      `The ${step} step isn't waiting for options (it is ${row.status}).`,
    );
  const parsed = parseOptions(step, raw, { brandId, voiceKeys: await voiceKeys(ctx.db) });
  if (!parsed.ok) return parsed;
  const missing: OptionIssue[] = [];
  for (const [i, option] of parsed.options.entries()) {
    for (const path of optionFiles(option)) {
      const { error } = await ctx.db.storage.from(BRANDS_BUCKET).createSignedUrl(path, 60);
      if (error)
        missing.push({
          field: `options.${i}`,
          message: `${path} hasn't been uploaded. PUT it to its upload_url first.`,
        });
    }
  }
  if (missing.length) return { ok: false, issues: missing };
  const saved = await updateStep(
    ctx,
    brandId,
    step,
    { status: "waiting", options: parsed.options as unknown as NonNullable<Json>, message: null },
    ["running"],
  );
  if (!saved) throw new FactoryError("not_running", `The ${step} step isn't running any more.`);
  return { ok: true };
}

/** A session couldn't finish the step: the page shows why and offers a redo. */
export async function failStep(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  message: string,
): Promise<void> {
  const text = message.trim().slice(0, 2000) || "The session couldn't finish this step.";
  const ok = await updateStep(ctx, brandId, step, { status: "failed", message: text }, ["running"]);
  if (!ok) throw new FactoryError("not_running", `The ${step} step isn't running.`);
}

async function chooseLogo(ctx: SetupCtx, brandId: string, path: string): Promise<void> {
  const format = path.toLowerCase().endsWith(".png") ? "png" : "svg";
  const off = await ctx.db
    .from("brand_assets")
    .update({ chosen: false })
    .eq("workspace_id", ctx.workspaceId)
    .eq("brand_id", brandId)
    .eq("kind", "logo");
  if (off.error) fail("saving the logo", off.error);
  const { error } = await ctx.db.from("brand_assets").upsert(
    {
      workspace_id: ctx.workspaceId,
      brand_id: brandId,
      kind: "logo",
      format,
      storage_path: path,
      chosen: true,
    },
    { onConflict: "storage_path" },
  );
  if (error) fail("saving the logo", error);
}

/**
 * Matthew picks option `index` of a waiting step: it is written into the brand, the step is
 * approved and the next step not yet approved starts.
 */
export async function pickOption(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  index: number,
): Promise<SetupStart> {
  const row = await stepOrThrow(ctx, brandId, step);
  if (row.status !== "waiting")
    throw new FactoryError("not_waiting", "These options have changed. Reload the page.");
  const option = row.options[index];
  if (!Number.isInteger(index) || !option)
    throw new FactoryError("not_found", "That option isn't there any more. Reload the page.");
  const claimed = await updateStep(
    ctx,
    brandId,
    step,
    { status: "approved", picked: option as unknown as Json, message: null },
    ["waiting"],
  );
  if (!claimed) throw new FactoryError("not_waiting", "This step was picked meanwhile.");

  const { logoPath, ...patch } = optionPatch(option);
  try {
    if (logoPath) await chooseLogo(ctx, brandId, logoPath);
    if (Object.keys(patch).length) {
      const saved = await saveBrand(ctx.db, ctx.workspaceId, brandId, patch);
      if (!saved.ok)
        throw new FactoryError(
          "invalid",
          "issues" in saved
            ? `That option no longer fits the kit: ${saved.issues.map((i) => i.message).join(" ")}`
            : "That brand no longer exists.",
        );
    }
  } catch (err) {
    // Nothing was written: the options stay up to pick again.
    await updateStep(ctx, brandId, step, {
      status: "waiting",
      picked: row.picked as unknown as Json,
    });
    throw err;
  }

  const steps = await getSteps(ctx.db, ctx.workspaceId, brandId);
  if (activeStep(steps)) return { kind: "done" };
  const next = nextStep(steps);
  if (!next) return { kind: "done" };
  return fireStep(ctx, brandId, next, null);
}

/** Note + Redo: runs the step again with Matthew's note (NOTE=), attempt + 1. */
export async function redoStep(
  ctx: SetupCtx,
  brandId: string,
  step: SetupStep,
  note: string,
): Promise<SetupStart> {
  const steps = await getSteps(ctx.db, ctx.workspaceId, brandId);
  const running = steps.find((s) => s.status === "running");
  if (running)
    throw new FactoryError(
      "running",
      running.step === step
        ? "This step is already running."
        : "Another step is running; wait for its options first.",
    );
  if (note.trim().length > NOTE_MAX)
    throw new FactoryError("too_long", `Keep the note to ${NOTE_MAX} characters.`);
  return fireStep(ctx, brandId, step, note);
}

/** Everything a set-up session needs (GET /api/brands/{id}/setup/brief). */
export async function setupBrief(ctx: SetupCtx, brandId: string) {
  const brand = await brandOrThrow(ctx, brandId);
  const steps = await getSteps(ctx.db, ctx.workspaceId, brandId);
  const voices = await ctx.db
    .from("factory_voices")
    .select("key, label, description, sample_url")
    .neq("kind", "clone")
    .order("sort");
  if (voices.error) fail("reading the voices", voices.error);
  const current = steps.find((s) => s.status === "running") ?? null;
  return {
    brand: {
      id: brand.id,
      name: brand.name,
      idea: brand.idea,
      promise: brand.promise,
      kit: brand.kit,
      kit_version: brand.kitVersion,
      voice_key: brand.voiceKey,
    },
    // The step this session works on (STEP=), with Matthew's note for a redo.
    step: current
      ? {
          step: current.step,
          attempt: current.attempt,
          note: current.note,
          ask: STEP_ASKS[current.step],
          // Earlier attempts' options are gone; a redo's note says what to change.
        }
      : null,
    // Every step so far: what was picked, and the note on it.
    steps: steps.map((s) => ({
      step: s.step,
      status: s.status,
      attempt: s.attempt,
      picked: s.picked,
      note: s.note,
    })),
    options: {
      count: { min: MIN_OPTIONS, max: MAX_OPTIONS },
      shape: {
        name: '{ "name", "promise", "why"? }',
        palette:
          '{ "palette": { ink, paper, muted, signal, second, problem }, "why"?, "preview"? }',
        type: '{ "typefaces": { "headline", "body" }, "why"?, "preview"? }',
        logo: '{ "logo": "brands/<id>/….svg", "why"?, "preview"? }',
        voice: '{ "voice_key", "why"? }',
        rules:
          '{ "treatments": { titles, backgrounds, icons, graphs, animation, transitions, audio }, "signature", "never": [], "why"? }',
        profiles:
          '{ "profiles": { "instagram"|"tiktok"|"youtube": { "handles": [], "name", "bio", "link"?, "first_posts"? } }, "why"? }',
      },
    },
    libraries: {
      color_roles: COLOR_ROLE_JOBS,
      contrast: {
        text_roles: TEXT_ROLES,
        min_text: MIN_TEXT_CONTRAST,
        graphic_roles: GRAPHIC_ROLES,
        min_graphic: MIN_GRAPHIC_CONTRAST,
        against: "ink",
      },
      typefaces: TYPEFACES,
      treatments: TREATMENTS,
      limits: {
        treatment: TREATMENT_MAX,
        signature: SIGNATURE_MAX,
        never_item: NEVER_ITEM_MAX,
        never_list: NEVER_LIST_MAX,
      },
      voices: voices.data,
      style_packs: STYLE_PACKS.map((s) => ({ key: s.key, label: s.label, suits: s.suits })),
      platforms: Object.fromEntries(
        PROFILE_PLATFORMS.map((p) => [
          p,
          {
            handle: PLATFORM_LIMITS[p].handle,
            name: PLATFORM_LIMITS[p].name,
            bio: PLATFORM_LIMITS[p].bio,
            handle_rule: PLATFORM_LIMITS[p].handleRule,
          },
        ]),
      ),
    },
  };
}

const UPLOAD_NAME = /^[a-z0-9][a-z0-9._-]{0,80}\.(svg|png)$/i;

/** Signed upload URLs for a session's files, under brands/<id>/setup/. */
export async function uploadUrls(
  ctx: SetupCtx,
  brandId: string,
  names: unknown,
): Promise<
  | { ok: true; uploads: { name: string; path: string; upload_url: string }[] }
  | { ok: false; issues: OptionIssue[] }
> {
  await brandOrThrow(ctx, brandId);
  if (!Array.isArray(names) || names.length === 0 || names.length > 10)
    return {
      ok: false,
      issues: [{ field: "files", message: 'Send 1 to 10 file names, e.g. ["logo-1.svg"].' }],
    };
  const issues: OptionIssue[] = [];
  names.forEach((n, i) => {
    if (typeof n !== "string" || !UPLOAD_NAME.test(n))
      issues.push({
        field: `files.${i}`,
        message:
          "A file name is letters, numbers, dots, hyphens or underscores, ending .svg or .png.",
      });
  });
  if (issues.length) return { ok: false, issues };
  const uploads = [];
  for (const name of names as string[]) {
    const path = `brands/${brandId}/setup/${name}`;
    const signed = await ctx.db.storage
      .from(BRANDS_BUCKET)
      .createSignedUploadUrl(path, { upsert: true });
    if (signed.error) fail("preparing an upload", signed.error);
    uploads.push({ name, path, upload_url: signed.data.signedUrl });
  }
  return { ok: true, uploads };
}

/** Short-lived links for the files the brand page shows (option previews and logos). */
export async function signedFileUrls(
  db: Db,
  paths: readonly string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(paths)];
  if (!unique.length) return {};
  const { data, error } = await db.storage.from(BRANDS_BUCKET).createSignedUrls(unique, 60 * 60);
  if (error) return {};
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

/** What the brand page shows of the set-up: the steps, links to their files, the chosen logo. */
export interface SetupView {
  brand: BrandRecord;
  steps: StepRow[];
  /** Signed links (an hour) for option previews, logos and the chosen logo, by storage path. */
  files: Record<string, string>;
  logoPath: string | null;
}

export async function setupView(db: Db, workspaceId: string, brandId: string): Promise<SetupView> {
  const ctx = { db, workspaceId };
  const [brand, steps, logo] = await Promise.all([
    brandOrThrow(ctx, brandId),
    getSteps(db, workspaceId, brandId),
    db
      .from("brand_assets")
      .select("storage_path")
      .eq("workspace_id", workspaceId)
      .eq("brand_id", brandId)
      .eq("kind", "logo")
      .eq("chosen", true)
      .limit(1),
  ]);
  if (logo.error) fail("reading the logo", logo.error);
  const logoPath = logo.data[0]?.storage_path ?? null;
  const paths = steps.flatMap((s) => s.options.flatMap(optionFiles));
  if (logoPath) paths.push(logoPath);
  return { brand, steps, files: await signedFileUrls(db, paths), logoPath };
}
