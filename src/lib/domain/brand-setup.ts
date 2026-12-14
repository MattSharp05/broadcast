/**
 * The guided brand set-up (ADR 0011, BC-50). A brand is set up in seven steps, in order; each is
 * run by a Claude Code session that posts 2–5 options, and Matthew picks one or writes a note
 * for a redo. A pick is written into the brand at once (name, kit, voice or logo).
 *
 * Pure: `parseOptions` checks what a session posted (every issue, never just the first),
 * `optionPatch` says what a pick writes, `nextStep` says which step comes next.
 */

import { BRAND_NAME_MAX, cleanBrandName } from "./accounts";
import {
  BRAND_PARTS,
  COLOR_ROLES,
  TREATMENTS,
  brandKitIssues,
  parseBrandKit,
  type BrandKit,
  type BrandPart,
  type KitIssue,
} from "./brand-kit";
import { PROFILE_PLATFORMS, parseProfileKits, profileIssues } from "./profile-kit";

export const SETUP_STEPS: readonly BrandPart[] = BRAND_PARTS;
export type SetupStep = BrandPart;

export const SETUP_STATUSES = ["pending", "running", "waiting", "approved", "failed"] as const;
export type SetupStatus = (typeof SETUP_STATUSES)[number];

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 5;
export const WHY_MAX = 400;
export const NOTE_MAX = 2000;
export const PROMISE_MAX = 200;
export const IDEA_MAX = 2000;

/** What each step asks a session for (sent in the brief, shown on the page). */
export const STEP_ASKS: Record<SetupStep, string> = {
  name: "Names with a one-line promise (what a viewer gets from every video).",
  palette:
    "Palettes: all six colour roles, text roles at least 4.5:1 on ink and graphic roles at least 3:1, with a preview frame.",
  type: "Typeface pairs (headline and body) from the open-licence list, with a sample title.",
  logo: "Logos drawn as SVG, readable at profile-picture size (110 px).",
  voice: "Voiceovers from the voice library that fit the promise.",
  rules:
    "Video rules: a treatment for each of titles, backgrounds, icons, graphs, animation, transitions and audio, a signature and a never-list.",
  profiles:
    "Profile copy for Instagram, TikTok and YouTube: handle suggestions, display name, bio within the limit, link line and first posts.",
};

/** One option, as stored and shown. Every option may say why and carry a preview image. */
interface OptionBase {
  why?: string;
  /** A preview image in the brands bucket (`brands/<brand id>/…`). */
  preview?: string;
}

export type SetupOption = OptionBase &
  (
    | { name: string; promise: string }
    | { palette: Required<NonNullable<BrandKit["palette"]>> }
    | { typefaces: Required<NonNullable<BrandKit["typefaces"]>> }
    | { logo: string }
    | { voice_key: string }
    | {
        treatments: Required<NonNullable<BrandKit["treatments"]>>;
        signature: string;
        never: string[];
      }
    | { profiles: NonNullable<BrandKit["profiles"]> }
  );

export interface OptionIssue {
  /** "options.1.palette.signal", "options", "step". */
  field: string;
  message: string;
}

export interface OptionContext {
  brandId: string;
  /** Voices a session may offer (`factory_voices.key`). */
  voiceKeys: readonly string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** A file a session uploaded for this brand (no `..`, inside its folder, svg or png). */
export function isBrandFile(
  path: string,
  brandId: string,
  ext: readonly string[] = ["svg", "png"],
) {
  if (!path.startsWith(`brands/${brandId}/`) || path.includes("..") || path.includes("//"))
    return false;
  const dot = path.lastIndexOf(".");
  return dot > 0 && ext.includes(path.slice(dot + 1).toLowerCase());
}

function kitIssuesAt(issues: KitIssue[], at: string): OptionIssue[] {
  return issues.map((i) => ({ field: `${at}.${i.field}`, message: i.message }));
}

function parseOne(
  step: SetupStep,
  raw: unknown,
  at: string,
  ctx: OptionContext,
): { option: SetupOption | null; issues: OptionIssue[] } {
  const issues: OptionIssue[] = [];
  if (!isRecord(raw)) return { option: null, issues: [{ field: at, message: "Not an object." }] };
  const base: OptionBase = {};
  const why = str(raw.why);
  if (why.length > WHY_MAX)
    issues.push({ field: `${at}.why`, message: `Keep "why" to ${WHY_MAX} characters.` });
  else if (why) base.why = why;
  const preview = str(raw.preview);
  if (preview) {
    if (!isBrandFile(preview, ctx.brandId))
      issues.push({
        field: `${at}.preview`,
        message: `The preview must be an svg or png uploaded under brands/${ctx.brandId}/.`,
      });
    else base.preview = preview;
  }

  const fail = (field: string, message: string) => {
    issues.push({ field: `${at}.${field}`, message });
  };

  switch (step) {
    case "name": {
      const name = cleanBrandName(str(raw.name));
      const promise = str(raw.promise);
      if (!name) fail("name", "Give a name.");
      else if (str(raw.name).length > BRAND_NAME_MAX)
        fail("name", `Keep the name to ${BRAND_NAME_MAX} characters.`);
      if (!promise) fail("promise", "Give the promise in one line.");
      else if (promise.length > PROMISE_MAX)
        fail("promise", `Keep the promise to ${PROMISE_MAX} characters.`);
      if (issues.length || !name) return { option: null, issues };
      return { option: { ...base, name, promise }, issues };
    }
    case "palette": {
      const kit = parseBrandKit({ palette: raw.palette });
      const palette = kit.palette ?? {};
      for (const role of COLOR_ROLES)
        if (!palette[role]) fail(`palette.${role}`, `Give a colour for ${role}.`);
      issues.push(...kitIssuesAt(brandKitIssues(kit), at));
      if (issues.length) return { option: null, issues };
      return {
        option: { ...base, palette: palette as Required<typeof palette> },
        issues,
      };
    }
    case "type": {
      const kit = parseBrandKit({ typefaces: raw.typefaces });
      const t = kit.typefaces ?? {};
      if (!t.headline) fail("typefaces.headline", "Give a headline typeface.");
      if (!t.body) fail("typefaces.body", "Give a body typeface.");
      issues.push(...kitIssuesAt(brandKitIssues(kit), at));
      if (issues.length || !t.headline || !t.body) return { option: null, issues };
      return { option: { ...base, typefaces: { headline: t.headline, body: t.body } }, issues };
    }
    case "logo": {
      const logo = str(raw.logo);
      if (!isBrandFile(logo, ctx.brandId))
        fail("logo", `The logo must be an svg or png uploaded under brands/${ctx.brandId}/.`);
      if (issues.length) return { option: null, issues };
      return { option: { ...base, logo }, issues };
    }
    case "voice": {
      const key = str(raw.voice_key);
      if (!key) fail("voice_key", "Give a voice_key from the brief's voices.");
      else if (!ctx.voiceKeys.includes(key))
        fail("voice_key", `${key} isn't in the voice library.`);
      if (issues.length) return { option: null, issues };
      return { option: { ...base, voice_key: key }, issues };
    }
    case "rules": {
      const kit = parseBrandKit({
        treatments: raw.treatments,
        signature: raw.signature,
        never: raw.never,
      });
      for (const t of TREATMENTS)
        if (!kit.treatments?.[t]) fail(`treatments.${t}`, `Give the ${t} treatment.`);
      if (!kit.signature) fail("signature", "Give the brand's signature.");
      if (!kit.never?.length) fail("never", "Give at least one thing the brand never does.");
      issues.push(...kitIssuesAt(brandKitIssues(kit), at));
      if (issues.length || !kit.treatments || !kit.signature || !kit.never)
        return { option: null, issues };
      return {
        option: {
          ...base,
          treatments: kit.treatments as Required<typeof kit.treatments>,
          signature: kit.signature,
          never: kit.never,
        },
        issues,
      };
    }
    case "profiles": {
      const profiles = parseProfileKits(raw.profiles);
      const missing = PROFILE_PLATFORMS.filter((p) => !profiles[p]);
      if (missing.length === PROFILE_PLATFORMS.length)
        fail("profiles", "Give the copy for at least one of instagram, tiktok and youtube.");
      issues.push(
        ...profileIssues(profiles).map((i) => ({ field: `${at}.${i.field}`, message: i.message })),
      );
      if (issues.length) return { option: null, issues };
      return { option: { ...base, profiles }, issues };
    }
  }
}

/** Checks a session's options for `step`; returns them cleaned, or every issue. */
export function parseOptions(
  step: SetupStep,
  raw: unknown,
  ctx: OptionContext,
): { ok: true; options: SetupOption[] } | { ok: false; issues: OptionIssue[] } {
  if (!Array.isArray(raw))
    return { ok: false, issues: [{ field: "options", message: "Send options as an array." }] };
  const issues: OptionIssue[] = [];
  if (raw.length < MIN_OPTIONS || raw.length > MAX_OPTIONS)
    issues.push({
      field: "options",
      message: `Send ${MIN_OPTIONS} to ${MAX_OPTIONS} options; got ${raw.length}.`,
    });
  const options: SetupOption[] = [];
  raw.slice(0, MAX_OPTIONS).forEach((o, i) => {
    const r = parseOne(step, o, `options.${i}`, ctx);
    issues.push(...r.issues);
    if (r.option) options.push(r.option);
  });
  return issues.length ? { ok: false, issues } : { ok: true, options };
}

/** Reads stored options back (written by `parseOptions`, so only the shape is trusted). */
export function storedOptions(json: unknown): SetupOption[] {
  return Array.isArray(json) ? (json.filter(isRecord) as unknown as SetupOption[]) : [];
}

/** What a pick writes into the brand. */
export interface OptionPatch {
  name?: string;
  promise?: string;
  kitParts?: Partial<BrandKit>;
  voiceKey?: string;
  /** A logo file to record as the brand's chosen logo. */
  logoPath?: string;
}

export function optionPatch(option: SetupOption): OptionPatch {
  if ("name" in option) return { name: option.name, promise: option.promise };
  if ("palette" in option) return { kitParts: { palette: option.palette } };
  if ("typefaces" in option) return { kitParts: { typefaces: option.typefaces } };
  if ("logo" in option) return { logoPath: option.logo };
  if ("voice_key" in option) return { voiceKey: option.voice_key };
  if ("treatments" in option)
    return {
      kitParts: {
        treatments: option.treatments,
        signature: option.signature,
        never: option.never,
      },
    };
  return { kitParts: { profiles: option.profiles } };
}

/** Every file an option points at (checked to exist before options are saved). */
export function optionFiles(option: SetupOption): string[] {
  const files: string[] = [];
  if (option.preview) files.push(option.preview);
  if ("logo" in option) files.push(option.logo);
  return files;
}

export interface StepState {
  step: SetupStep;
  status: SetupStatus;
}

/** The first step in order that isn't approved, or null when every step is. */
export function nextStep(steps: readonly StepState[]): SetupStep | null {
  const approved = new Set(steps.filter((s) => s.status === "approved").map((s) => s.step));
  return SETUP_STEPS.find((s) => !approved.has(s)) ?? null;
}

/** The step a session is working on or Matthew is choosing in, if any. */
export function activeStep(steps: readonly StepState[]): StepState | null {
  return (
    steps.find((s) => s.status === "running" || s.status === "waiting" || s.status === "failed") ??
    null
  );
}

export function isSetupStep(v: unknown): v is SetupStep {
  return typeof v === "string" && (SETUP_STEPS as readonly string[]).includes(v);
}
