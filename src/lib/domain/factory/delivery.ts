/**
 * Delivery checks (pure, ADR 0008): whether a version and its pack are ready to post as a Reel.
 * Format limits come from src/lib/media/checks.ts (the same ones every upload passes); caption
 * credits from captions.ts. Posting itself stays Matthew's action: a ready pack only says it can be.
 */

import { REELS, checkVideo, sizeLabel } from "@/lib/media/checks";
import { checkSlides } from "@/lib/domain/carousel";
import { CAPTION_MAX } from "./captions";

/** What a pack can hold (and the platforms' hard limit). */
export const HASHTAGS_MAX = 30;
/**
 * Ready to post on Instagram takes at most 5 (playbook Ch 10: the factory writes 2–5 descriptive
 * hashtags; more reads as spam). Other platforms keep HASHTAGS_MAX.
 */
export const INSTAGRAM_HASHTAGS_MAX = 5;

/** The most hashtags the ready-to-post check allows on a platform (Instagram when unknown). */
export function hashtagLimit(platform: string | null | undefined): number {
  return !platform || platform === "instagram" ? INSTAGRAM_HASHTAGS_MAX : HASHTAGS_MAX;
}
export const LOUDNESS_LUFS = { min: -16, max: -12 } as const;
export const TRUE_PEAK_MAX_DB = -1;

export type DeliveryCheckKey =
  | "slides"
  | "aspect"
  | "size"
  | "duration"
  | "caption_length"
  | "credits"
  | "nc_credits"
  | "hashtags"
  | "hashtag_repeats"
  | "ai_flag"
  | "ai_disclosure"
  | "loudness"
  | "true_peak"
  | "cover";

export interface DeliveryCheck {
  key: DeliveryCheckKey;
  ok: boolean;
  /** Why it fails (empty when ok). */
  message: string;
}

export interface DeliveryInput {
  /** An image carousel's slides: checked against the carousel limits instead of the Reel ones. */
  slides?: readonly { width: number; height: number; bytes: number }[] | null;
  width: number;
  height: number;
  durationS: number;
  bytes: number;
  /** Measured integrated loudness / true peak, when the render reported them. */
  loudnessLufs?: number | null;
  truePeakDb?: number | null;
  caption: string;
  /** creditLines() for this video: every line must appear in the caption. */
  credits: readonly string[];
  hashtags: readonly string[];
  /** The video shows an AI avatar. */
  avatar: boolean;
  /** The post will be flagged as AI-generated (posts.is_ai_generated). */
  aiFlag: boolean;
  /** A cover frame was picked (the Ready to post tab); left out, no cover check. */
  coverChosen?: boolean;
  /** The account's platform; left out, Instagram (the MVP's only one). */
  platform?: string | null;
  /**
   * The account's AI disclosure checklist (Instagram's AI-generated profile label and the
   * "AI creator" bio line, ticked on the Accounts page). Checked on avatar videos when given; left
   * out (no account known yet), no check.
   */
  aiDisclosure?: { label: boolean; bio: boolean } | null;
  /** The account is tagged Commercial (tags.ts): NonCommercial credits fail. Left out, no check. */
  commercial?: boolean;
}

/**
 * Checks about the account rather than the video: a new render doesn't fix them (Matthew does, on
 * the Accounts page or by choosing other music), so a routine doesn't redo the render for them.
 */
export const ACCOUNT_CHECKS: readonly DeliveryCheckKey[] = ["ai_disclosure", "nc_credits"];

/** What each check is about, for the checks panel. */
export const CHECK_LABELS: Record<DeliveryCheckKey, string> = {
  slides: "Images",
  aspect: "9:16",
  size: "File size",
  duration: "Length",
  caption_length: "Caption length",
  credits: "Credits in the caption",
  nc_credits: "Licences for a commercial account",
  hashtags: "Hashtags",
  hashtag_repeats: "Hashtags add new words",
  ai_flag: "AI label",
  ai_disclosure: "AI disclosure on the account",
  loudness: "Loudness",
  true_peak: "True peak",
  cover: "Cover",
};

/**
 * A hashtag as stored: without `#`, letters, digits and underscores only (Instagram stops a tag at
 * anything else). Null when nothing usable is left.
 */
export function normaliseHashtag(raw: string): string | null {
  const tag = raw.trim().replace(/^#+/, "");
  if (!tag || !/^[\p{L}\p{N}_]+$/u.test(tag)) return null;
  return tag.slice(0, 100);
}

/** Adds tags from typed text (spaces, commas or # separate them); duplicates and junk dropped. */
export function addHashtags(existing: readonly string[], typed: string): string[] {
  const out = [...existing];
  const seen = new Set(out.map((t) => t.toLowerCase()));
  for (const part of typed.split(/[\s,#]+/)) {
    const tag = normaliseHashtag(part);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  }
  return out;
}

/** Hashtags in the pack plus any written in the caption, counted once each (case-insensitive). */
export function countHashtags(caption: string, hashtags: readonly string[]): number {
  const tags = new Set<string>();
  for (const t of hashtags) {
    const tag = t.trim().replace(/^#/, "").toLowerCase();
    if (tag) tags.add(tag);
  }
  for (const m of caption.matchAll(/#([\p{L}\p{N}_]+)/gu)) tags.add((m[1] ?? "").toLowerCase());
  return tags.size;
}

/**
 * The caption as it will be posted: the pack's hashtags that aren't already in it are added on
 * their own line at the end.
 */
export function postedCaption(caption: string, hashtags: readonly string[]): string {
  const inCaption = new Set(
    [...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => (m[1] ?? "").toLowerCase()),
  );
  const extra: string[] = [];
  for (const t of hashtags) {
    const tag = t.trim().replace(/^#/, "");
    if (tag && !inCaption.has(tag.toLowerCase())) {
      inCaption.add(tag.toLowerCase());
      extra.push(`#${tag}`);
    }
  }
  const text = caption.trimEnd();
  if (!extra.length) return text;
  return `${text}${text ? "\n\n" : ""}${extra.join(" ")}`;
}

const TAG_RE = /#([\p{L}\p{N}_]+)/gu;

/**
 * The hashtags (pack and caption) that repeat a word of the caption (playbook Ch 10: a hashtag
 * adds a word the caption doesn't already say). The caption's own hashtags and its credit lines
 * aren't counted as caption words. Returned once each, as written, with their `#`.
 */
export function repeatedHashtags(
  caption: string,
  hashtags: readonly string[],
  credits: readonly string[] = [],
): string[] {
  const creditSet = new Set(credits.map((c) => c.trim()).filter(Boolean));
  const body = caption
    .split("\n")
    .filter((line) => !creditSet.has(line.trim()))
    .join("\n")
    .replace(TAG_RE, " ");
  const words = new Set(
    body
      .toLowerCase()
      .split(/[^\p{L}\p{N}_]+/u)
      .filter(Boolean),
  );
  const out: string[] = [];
  const seen = new Set<string>();
  const tags = [
    ...hashtags.map((t) => t.trim().replace(/^#+/, "")),
    ...[...caption.matchAll(TAG_RE)].map((m) => m[1] ?? ""),
  ];
  for (const tag of tags) {
    const lower = tag.toLowerCase();
    if (!lower || seen.has(lower)) continue;
    seen.add(lower);
    if (words.has(lower)) out.push(`#${tag}`);
  }
  return out;
}

/**
 * Credit lines under a NonCommercial licence (CC BY-NC, BY-NC-SA, BY-NC-ND, or "NonCommercial"
 * spelled out): they can't go out on an account tagged Commercial.
 */
export function nonCommercialCredits(credits: readonly string[]): string[] {
  return credits.filter(
    (c) => /(?:^|[^A-Za-z])NC(?:[^A-Za-z]|$)/.test(c) || /non-?commercial/i.test(c),
  );
}

const pass = (key: DeliveryCheckKey): DeliveryCheck => ({ key, ok: true, message: "" });
const fail = (key: DeliveryCheckKey, message: string): DeliveryCheck => ({
  key,
  ok: false,
  message,
});

function slidesCheck(slides: NonNullable<DeliveryInput["slides"]>): DeliveryCheck {
  const issues = checkSlides(slides);
  return issues.length ? fail("slides", issues.map((i) => i.message).join(" ")) : pass("slides");
}

/** The Reel format checks: shape, size and length. */
function videoChecks(input: DeliveryInput): DeliveryCheck[] {
  const issues = checkVideo({
    width: input.width,
    height: input.height,
    durationS: input.durationS,
  });
  const issue = (...codes: string[]) => issues.find((i) => codes.includes(i.code));
  const checks: DeliveryCheck[] = [];

  const aspect = issue("aspect", "width");
  checks.push(aspect ? fail("aspect", aspect.message) : pass("aspect"));

  checks.push(
    input.bytes > REELS.maxBytes
      ? fail(
          "size",
          `This version is ${sizeLabel(input.bytes)}. Reels can be up to ${sizeLabel(REELS.maxBytes)}.`,
        )
      : pass("size"),
  );

  const duration = issue("too_short", "too_long");
  checks.push(duration ? fail("duration", duration.message) : pass("duration"));
  return checks;
}

/** Every check, in display order. Loudness checks only appear when the render reported them. */
export function deliveryChecks(input: DeliveryInput): DeliveryCheck[] {
  const checks: DeliveryCheck[] = input.slides ? [slidesCheck(input.slides)] : videoChecks(input);

  const caption = input.caption;
  const posted = postedCaption(caption, input.hashtags);
  checks.push(
    posted.length > CAPTION_MAX
      ? fail(
          "caption_length",
          `The caption with its hashtags is ${posted.length} characters. Instagram allows ${CAPTION_MAX}.`,
        )
      : pass("caption_length"),
  );

  const missing = input.credits.filter((c) => c.trim() && !caption.includes(c.trim()));
  checks.push(
    missing.length
      ? fail(
          "credits",
          `The caption is missing ${missing.length === 1 ? "a credit" : "credits"}: ${missing.join(" · ")}`,
        )
      : pass("credits"),
  );

  if (input.commercial !== undefined) {
    const nc = input.commercial ? nonCommercialCredits(input.credits) : [];
    checks.push(
      nc.length
        ? fail(
            "nc_credits",
            `The account is tagged Commercial, and ${nc.length === 1 ? "a credit is" : "credits are"} NonCommercial (CC BY-NC): ${nc.join(" · ")}. Use CC BY or CC0 music, voice and imagery here, or remove the Commercial tag if the account doesn't sell anything.`,
          )
        : pass("nc_credits"),
    );
  }

  const tags = countHashtags(caption, input.hashtags);
  const limit = hashtagLimit(input.platform);
  const instagram = limit === INSTAGRAM_HASHTAGS_MAX;
  checks.push(
    tags > limit
      ? fail(
          "hashtags",
          instagram
            ? `There are ${tags} hashtags. Keep Instagram posts to ${limit} descriptive ones.`
            : `There are ${tags} hashtags. This platform allows ${limit}.`,
        )
      : pass("hashtags"),
  );

  const repeats = repeatedHashtags(caption, input.hashtags, input.credits);
  checks.push(
    repeats.length
      ? fail(
          "hashtag_repeats",
          `${repeats.join(" ")} ${repeats.length === 1 ? "repeats a word" : "repeat words"} of the caption. Use hashtags that add words the caption doesn't say.`,
        )
      : pass("hashtag_repeats"),
  );

  checks.push(
    input.avatar && !input.aiFlag
      ? fail("ai_flag", "This video has an AI avatar, so the post must be flagged as AI-generated.")
      : pass("ai_flag"),
  );

  const disclosure = input.aiDisclosure;
  if (input.avatar && disclosure) {
    const todo = [
      ...(disclosure.label ? [] : ["turn on Instagram's AI-generated profile label"]),
      ...(disclosure.bio ? [] : ["add “AI creator” to the bio"]),
    ];
    checks.push(
      todo.length
        ? fail(
            "ai_disclosure",
            `This avatar video needs its account disclosed as AI first: ${todo.join(" and ")}, then tick it on the Accounts page.`,
          )
        : pass("ai_disclosure"),
    );
  }

  const lufs = input.loudnessLufs;
  if (lufs !== null && lufs !== undefined) {
    checks.push(
      lufs < LOUDNESS_LUFS.min || lufs > LOUDNESS_LUFS.max
        ? fail(
            "loudness",
            `The mix is ${lufs} LUFS. Aim for ${LOUDNESS_LUFS.min} to ${LOUDNESS_LUFS.max} LUFS.`,
          )
        : pass("loudness"),
    );
  }
  const peak = input.truePeakDb;
  if (peak !== null && peak !== undefined) {
    checks.push(
      peak > TRUE_PEAK_MAX_DB
        ? fail(
            "true_peak",
            `The true peak is ${peak} dBTP. Keep it at ${TRUE_PEAK_MAX_DB} dBTP or below.`,
          )
        : pass("true_peak"),
    );
  }
  if (input.coverChosen !== undefined) {
    checks.push(input.coverChosen ? pass("cover") : fail("cover", "Pick a frame for the cover."));
  }
  return checks;
}

/** True when every check passes. */
export function deliveryReady(checks: readonly DeliveryCheck[]): boolean {
  return checks.every((c) => c.ok);
}
