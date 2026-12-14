/**
 * Profile kits (ADR 0011): what Matthew needs to set up a brand's profile on each platform by
 * hand. Broadcast never creates accounts or changes them on the platforms; it only hands over
 * the copy and pictures. Pure.
 *
 * The `profiles` set-up step writes the copy (handles, display name, bio, link line, first-posts
 * advice) into the brand kit; it is checked against these limits.
 */

export const PROFILE_PLATFORMS = ["instagram", "tiktok", "youtube"] as const;
export type ProfilePlatform = (typeof PROFILE_PLATFORMS)[number];

export const PROFILE_PLATFORM_LABELS: Record<ProfilePlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export interface PlatformLimits {
  handle: number;
  name: number;
  bio: number;
  /** Which characters a handle may use. */
  handlePattern: RegExp;
  handleRule: string;
}

/** Each platform's own limits (their help pages, December 2026). */
export const PLATFORM_LIMITS: Record<ProfilePlatform, PlatformLimits> = {
  instagram: {
    handle: 30,
    name: 30,
    bio: 150,
    handlePattern: /^[a-z0-9._]+$/i,
    handleRule: "letters, numbers, full stops and underscores",
  },
  tiktok: {
    handle: 24,
    name: 30,
    bio: 80,
    handlePattern: /^[a-z0-9._]+$/i,
    handleRule: "letters, numbers, full stops and underscores",
  },
  youtube: {
    handle: 30,
    name: 100,
    bio: 1000,
    handlePattern: /^[a-z0-9._-]+$/i,
    handleRule: "letters, numbers, full stops, hyphens and underscores",
  },
};

export const PROFILE_LINK_MAX = 200;
export const FIRST_POSTS_MAX = 600;
export const HANDLES_MAX = 5;

/** The copy for one platform's profile. */
export interface ProfileCopy {
  /** Handle suggestions, best first, without the @. */
  handles: string[];
  /** Display name. */
  name: string;
  bio: string;
  /** The link line under the bio, if any. */
  link?: string;
  /** What to post first, in a sentence or two. */
  firstPosts?: string;
}

export type ProfileKits = Partial<Record<ProfilePlatform, ProfileCopy>>;

export interface ProfileIssue {
  field: string;
  message: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v.trim() : undefined;
}

/** Stored json → profile copy per platform; unknown keys and wrong types are dropped. */
export function parseProfileKits(json: unknown): ProfileKits {
  if (!isRecord(json)) return {};
  const out: ProfileKits = {};
  for (const p of PROFILE_PLATFORMS) {
    const v = json[p];
    if (!isRecord(v)) continue;
    const handles = Array.isArray(v.handles)
      ? v.handles
          .map(str)
          .filter((s): s is string => Boolean(s))
          .map((h) => h.replace(/^@/, ""))
      : [];
    const copy: ProfileCopy = { handles, name: str(v.name) ?? "", bio: str(v.bio) ?? "" };
    const link = str(v.link);
    const firstPosts = str(v.firstPosts) ?? str(v.first_posts);
    if (link) copy.link = link;
    if (firstPosts) copy.firstPosts = firstPosts;
    out[p] = copy;
  }
  return out;
}

/** What breaks a platform's limits. `prefix` is the field path before the platform. */
export function profileIssues(kits: ProfileKits, prefix = "profiles"): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  for (const p of PROFILE_PLATFORMS) {
    const copy = kits[p];
    if (!copy) continue;
    const lim = PLATFORM_LIMITS[p];
    const label = PROFILE_PLATFORM_LABELS[p];
    const at = `${prefix}.${p}`;
    if (!copy.handles.length)
      issues.push({ field: `${at}.handles`, message: `${label} needs at least one handle.` });
    if (copy.handles.length > HANDLES_MAX)
      issues.push({
        field: `${at}.handles`,
        message: `${label} has ${copy.handles.length} handles; suggest at most ${HANDLES_MAX}.`,
      });
    copy.handles.forEach((h, i) => {
      if (h.length > lim.handle)
        issues.push({
          field: `${at}.handles.${i}`,
          message: `@${h} is ${h.length} characters; ${label} allows ${lim.handle}.`,
        });
      if (!lim.handlePattern.test(h))
        issues.push({
          field: `${at}.handles.${i}`,
          message: `@${h}: ${label} handles use only ${lim.handleRule}.`,
        });
    });
    if (!copy.name) issues.push({ field: `${at}.name`, message: `${label} needs a display name.` });
    else if (copy.name.length > lim.name)
      issues.push({
        field: `${at}.name`,
        message: `The ${label} name is ${copy.name.length} characters; it allows ${lim.name}.`,
      });
    if (!copy.bio) issues.push({ field: `${at}.bio`, message: `${label} needs a bio.` });
    else if (Array.from(copy.bio).length > lim.bio)
      issues.push({
        field: `${at}.bio`,
        message: `The ${label} bio is ${Array.from(copy.bio).length} characters; it allows ${lim.bio}.`,
      });
    if (copy.link && copy.link.length > PROFILE_LINK_MAX)
      issues.push({
        field: `${at}.link`,
        message: `The ${label} link line is over ${PROFILE_LINK_MAX} characters.`,
      });
    if (copy.firstPosts && copy.firstPosts.length > FIRST_POSTS_MAX)
      issues.push({
        field: `${at}.firstPosts`,
        message: `The ${label} first-posts advice is over ${FIRST_POSTS_MAX} characters.`,
      });
  }
  return issues;
}
