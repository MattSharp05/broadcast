import { parseProfileKits, profileIssues, type ProfileKits } from "./profile-kit";

/**
 * A brand's kit (ADR 0011): the decisions written down so that every video, and every Claude
 * session making one, draws the same frame. Fields follow the Explainer Playbook Ch 4 decisions
 * (video-editor `lab/playbook/README.md`): a palette with one job per colour, two typefaces,
 * treatments, a signature and a never-list. The voiceover, idea and promise are columns on the
 * brand, not part of the kit json.
 *
 * Pure: `parseBrandKit` turns stored json into a kit (dropping what it doesn't know),
 * `brandKitIssues` lists what's wrong with one, `brandReadiness` says which parts are done.
 * An empty kit is valid: brands made before kits existed keep working.
 */

export const COLOR_ROLES = ["ink", "paper", "muted", "signal", "second", "problem"] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

/** What each role is for (shown on the brand page and sent to sessions). */
export const COLOR_ROLE_JOBS: Record<ColorRole, string> = {
  ink: "Background",
  paper: "Objects and main text",
  muted: "Context: gridlines, axes, labels, source lines",
  signal: "The one thing to notice right now",
  second: "A second data series or category, always labelled",
  problem: "Cost or problem, large text and shapes only",
};

/** Roles that carry text: at least 4.5:1 on ink (WCAG AA). */
export const TEXT_ROLES: readonly ColorRole[] = ["paper", "muted", "signal"];
/** Roles used for shapes and large text: at least 3:1 on ink. */
export const GRAPHIC_ROLES: readonly ColorRole[] = ["second", "problem"];
export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_GRAPHIC_CONTRAST = 3;

/** Open-licence (SIL OFL) typefaces a kit may use: rendered text in a video is output. */
export const TYPEFACES = [
  "Space Grotesk",
  "Inter",
  "Inter Tight",
  "Manrope",
  "DM Sans",
  "IBM Plex Sans",
  "Archivo",
  "Sora",
  "Outfit",
  "Plus Jakarta Sans",
  "Work Sans",
  "Lexend",
  "Fraunces",
  "Playfair Display",
  "Source Serif 4",
  "JetBrains Mono",
] as const;

export const TREATMENTS = [
  "titles",
  "backgrounds",
  "icons",
  "graphs",
  "animation",
  "transitions",
  "audio",
] as const;
export type Treatment = (typeof TREATMENTS)[number];

export const TREATMENT_LABELS: Record<Treatment, string> = {
  titles: "Titles",
  backgrounds: "Backgrounds",
  icons: "Icons",
  graphs: "Graphs",
  animation: "Animation",
  transitions: "Transitions",
  audio: "Audio",
};

export const TREATMENT_MAX = 400;
export const SIGNATURE_MAX = 300;
export const NEVER_ITEM_MAX = 120;
export const NEVER_LIST_MAX = 12;

export interface Typefaces {
  /** Headlines and numbers. */
  headline: string;
  /** Captions and labels. */
  body: string;
}

export interface BrandKit {
  palette?: Partial<Record<ColorRole, string>>;
  typefaces?: Partial<Typefaces>;
  treatments?: Partial<Record<Treatment, string>>;
  /** The brand's recognisable move, e.g. "every video ends on the amber dot closing the loop". */
  signature?: string;
  /** Things this brand never does. */
  never?: string[];
  /** Profile copy per platform (the `profiles` set-up step; src/lib/domain/profile-kit.ts). */
  profiles?: ProfileKits;
}

export interface KitIssue {
  /** Where it is: "palette.signal", "typefaces.body", "treatments.titles", "signature", "never.2". */
  field: string;
  message: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v.trim() : undefined;
}

/**
 * Stored json → a kit. Unknown keys and wrongly typed values are dropped (never thrown), empty
 * strings are left out, hex colours are lower-cased. Run `brandKitIssues` to judge the result.
 */
export function parseBrandKit(json: unknown): BrandKit {
  if (!isRecord(json)) return {};
  const kit: BrandKit = {};

  if (isRecord(json.palette)) {
    const palette: Partial<Record<ColorRole, string>> = {};
    for (const role of COLOR_ROLES) {
      const v = str(json.palette[role]);
      if (v) palette[role] = v.toLowerCase();
    }
    if (Object.keys(palette).length) kit.palette = palette;
  }

  if (isRecord(json.typefaces)) {
    const typefaces: Partial<Typefaces> = {};
    const headline = str(json.typefaces.headline);
    const body = str(json.typefaces.body);
    if (headline) typefaces.headline = headline;
    if (body) typefaces.body = body;
    if (Object.keys(typefaces).length) kit.typefaces = typefaces;
  }

  if (isRecord(json.treatments)) {
    const treatments: Partial<Record<Treatment, string>> = {};
    for (const t of TREATMENTS) {
      const v = str(json.treatments[t]);
      if (v) treatments[t] = v;
    }
    if (Object.keys(treatments).length) kit.treatments = treatments;
  }

  const signature = str(json.signature);
  if (signature) kit.signature = signature;

  if (Array.isArray(json.never)) {
    const never = json.never.map(str).filter((s): s is string => Boolean(s));
    if (never.length) kit.never = never;
  }

  if (isRecord(json.profiles)) {
    const profiles = parseProfileKits(json.profiles);
    if (Object.keys(profiles).length) kit.profiles = profiles;
  }

  return kit;
}

/** WCAG relative luminance of a `#rrggbb` colour. */
export function relativeLuminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const r = channel((n >> 16) & 0xff);
  const g = channel((n >> 8) & 0xff);
  const b = channel(n & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, (L1 + 0.05) ÷ (L2 + 0.05) with L1 the lighter; 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Rounded down to one decimal, so a shown "4.5:1" never hides a 4.49 that fails. */
export function formatRatio(ratio: number): string {
  return `${Math.floor(ratio * 10) / 10}:1`;
}

/** Every problem with a kit; [] when it can be saved. Missing parts are not issues. */
export function brandKitIssues(kit: BrandKit): KitIssue[] {
  const issues: KitIssue[] = [];
  const palette = kit.palette ?? {};

  for (const role of COLOR_ROLES) {
    const v = palette[role];
    if (v !== undefined && !HEX.test(v)) {
      issues.push({
        field: `palette.${role}`,
        message: `${capitalise(role)} must be a colour like #1a2b3c.`,
      });
    }
  }

  const ink = palette.ink && HEX.test(palette.ink) ? palette.ink : null;
  if (ink) {
    for (const role of [...TEXT_ROLES, ...GRAPHIC_ROLES]) {
      const v = palette[role];
      if (!v || !HEX.test(v)) continue;
      const min = TEXT_ROLES.includes(role) ? MIN_TEXT_CONTRAST : MIN_GRAPHIC_CONTRAST;
      const ratio = contrastRatio(v, ink);
      if (ratio < min) {
        issues.push({
          field: `palette.${role}`,
          message: `${capitalise(role)} has ${formatRatio(ratio)} on ink; it needs at least ${min}:1.`,
        });
      }
    }
  }

  const seen = new Map<string, ColorRole>();
  for (const role of COLOR_ROLES) {
    const v = palette[role];
    if (!v || !HEX.test(v)) continue;
    const other = seen.get(v);
    if (other) {
      issues.push({
        field: `palette.${role}`,
        message: `${capitalise(role)} is the same colour as ${other}; each colour has one job.`,
      });
    } else seen.set(v, role);
  }

  for (const slot of ["headline", "body"] as const) {
    const v = kit.typefaces?.[slot];
    if (v !== undefined && !(TYPEFACES as readonly string[]).includes(v)) {
      issues.push({
        field: `typefaces.${slot}`,
        message: `${v} isn't in the open-licence list (${TYPEFACES.slice(0, 3).join(", ")}, …).`,
      });
    }
  }

  for (const t of TREATMENTS) {
    const v = kit.treatments?.[t];
    if (v !== undefined && v.length > TREATMENT_MAX) {
      issues.push({
        field: `treatments.${t}`,
        message: `${TREATMENT_LABELS[t]} is ${v.length} characters; keep it to ${TREATMENT_MAX}.`,
      });
    }
  }

  if (kit.signature !== undefined && kit.signature.length > SIGNATURE_MAX) {
    issues.push({
      field: "signature",
      message: `The signature is ${kit.signature.length} characters; keep it to ${SIGNATURE_MAX}.`,
    });
  }

  const never = kit.never ?? [];
  if (never.length > NEVER_LIST_MAX) {
    issues.push({
      field: "never",
      message: `The never-list has ${never.length} items; keep it to ${NEVER_LIST_MAX}.`,
    });
  }
  never.forEach((item, i) => {
    if (item.length > NEVER_ITEM_MAX) {
      issues.push({
        field: `never.${i}`,
        message: `Item ${i + 1} is ${item.length} characters; keep it to ${NEVER_ITEM_MAX}.`,
      });
    }
  });

  if (kit.profiles) issues.push(...profileIssues(kit.profiles));

  return issues;
}

export const BRAND_PARTS = [
  "name",
  "palette",
  "type",
  "logo",
  "voice",
  "rules",
  "profiles",
] as const;
export type BrandPart = (typeof BRAND_PARTS)[number];

export const BRAND_PART_LABELS: Record<BrandPart, string> = {
  name: "Name and promise",
  palette: "Palette",
  type: "Typefaces",
  logo: "Logo",
  voice: "Voiceover",
  rules: "Video rules",
  profiles: "Profile kits",
};

export interface BrandState {
  name: string;
  promise: string;
  kit: BrandKit;
  voiceKey: string | null;
  hasLogo: boolean;
}

export interface Readiness {
  done: BrandPart[];
  missing: BrandPart[];
  ready: boolean;
}

/** Which parts of a brand are done. Ready = every part, and the kit has no issues. */
export function brandReadiness(brand: BrandState): Readiness {
  const { kit } = brand;
  const has: Record<BrandPart, boolean> = {
    name: Boolean(brand.name.trim() && brand.promise.trim()),
    palette: COLOR_ROLES.every((r) => Boolean(kit.palette?.[r])),
    type: Boolean(kit.typefaces?.headline && kit.typefaces.body),
    logo: brand.hasLogo,
    voice: Boolean(brand.voiceKey),
    rules:
      TREATMENTS.every((t) => Boolean(kit.treatments?.[t])) &&
      Boolean(kit.signature) &&
      (kit.never?.length ?? 0) > 0,
    profiles: Object.keys(kit.profiles ?? {}).length > 0,
  };
  const done = BRAND_PARTS.filter((p) => has[p]);
  const missing = BRAND_PARTS.filter((p) => !has[p]);
  return { done, missing, ready: missing.length === 0 && brandKitIssues(kit).length === 0 };
}

/** True when the kit holds nothing (a brand made before kits, or one not set up yet). */
export function isEmptyKit(kit: BrandKit): boolean {
  return Object.keys(kit).length === 0;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
