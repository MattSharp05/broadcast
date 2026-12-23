/**
 * `POST /api/routines` (ADR 0014, docs/content-api.md → Routines): a routine asked for by a Claude
 * session with the content API key, checked and turned into what `saveRoutine` takes. Pure.
 * It answers with every problem at once, so the caller can fix them in one go.
 */
import { accountRef, pinnedAt, type AccountRef } from "./content-api";
import { CONTENT_FORMATS } from "./carousel";
import { styleLook } from "./factory/looks";
import { cleanGenre } from "./genres";
import {
  EMPTY_CONFIG,
  QUOTA_PER_DAY,
  daysLater,
  parseConfig,
  type Approval,
  type RoutineConfig,
} from "./routines";

export interface RoutineRequest {
  name: string;
  accounts: AccountRef[];
  startsAt: Date;
  endsAt: Date;
  postsPerDay: number;
  windowStart: string;
  windowEnd: string;
  leadMinutes: number;
  maxParallel: number;
  approval: Approval;
  tags: string[];
  config: RoutineConfig;
  templateId: string | null;
  /** Lay the schedule out and answer with it, saving nothing. */
  dryRun: boolean;
}

export interface RoutineChoices {
  styles: readonly string[];
  voices: readonly string[];
  music: readonly string[];
  templates: readonly { id: string; name: string; config: RoutineConfig }[];
}

const FIELDS = [
  "name",
  "accounts",
  "starts_at",
  "ends_at",
  "days",
  "posts_per_day",
  "window_start",
  "window_end",
  "lead_minutes",
  "max_parallel",
  "approval",
  "tags",
  "template",
  "posts",
  "genre_mix",
  "styles",
  "voices",
  "music",
  "references",
  "rules",
  "dry_run",
];
const POST_FIELDS = ["format", "look", "styles", "genre", "note"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function parseRoutineRequest(
  body: Record<string, unknown>,
  ctx: { now: Date; timezone: string; choices: RoutineChoices },
): { ok: true; value: RoutineRequest } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const say = (m: string) => {
    problems.push(m);
  };
  for (const k of Object.keys(body))
    if (!FIELDS.includes(k))
      say(
        k === "use_avatar" || k === "budget_usd"
          ? `\`${k}\` can't be set here: avatar clips cost money, so Matthew switches them on on the routine's page.`
          : `\`${k}\` isn't a field. Use: ${FIELDS.join(", ")}.`,
      );

  const accounts: AccountRef[] = [];
  if (!Array.isArray(body.accounts) || body.accounts.length === 0)
    say('Name the accounts to post on: `accounts: ["handle"]`.');
  else
    for (const a of body.accounts as unknown[]) {
      const ref = typeof a === "string" ? accountRef(a) : null;
      if (ref) accounts.push(ref);
      else say(`${JSON.stringify(a)} isn't an account handle or id.`);
    }

  const whole = (key: string, fallback: number, min: number, max: number): number => {
    const v = body[key] ?? fallback;
    if (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max) return v;
    say(`\`${key}\` must be a whole number from ${min} to ${max}.`);
    return fallback;
  };
  const time = (key: string, fallback: string): string => {
    const v = body[key] ?? fallback;
    if (typeof v === "string" && TIME.test(v)) return v;
    say(`\`${key}\` must be a time like "09:00".`);
    return fallback;
  };
  const at = (key: string): Date | null => {
    const v = body[key];
    if (v === undefined || v === "now") return null;
    const d = typeof v === "string" ? pinnedAt(v, ctx.timezone) : null;
    if (!d) say(`\`${key}\` must be a date and time like "2026-11-08T12:00" (workspace time).`);
    return d;
  };

  const startsAt = at("starts_at") ?? ctx.now;
  if (startsAt.getTime() < ctx.now.getTime() - 60_000) say("`starts_at` has passed.");
  let endsAt = startsAt;
  if (body.days !== undefined && body.ends_at !== undefined)
    say("Send `days` or `ends_at`, not both.");
  else if (body.days !== undefined)
    endsAt = daysLater(startsAt, whole("days", 1, 1, 366), ctx.timezone);
  else if (body.ends_at === undefined || body.ends_at === "now")
    say("Say how long it runs: `days: 5`, or `ends_at`.");
  else endsAt = at("ends_at") ?? startsAt;

  const postsPerDay = whole("posts_per_day", 1, 1, QUOTA_PER_DAY);
  if (body.posts_per_day === undefined) say("Say how often it posts: `posts_per_day: 5`.");

  const approval = body.approval ?? "auto";
  if (approval !== "auto" && approval !== "review")
    say('`approval` must be "auto" (post when ready) or "review" (wait for Matthew).');

  let base: RoutineConfig = { ...EMPTY_CONFIG };
  let templateId: string | null = null;
  if (body.template !== undefined) {
    const t = ctx.choices.templates.find(
      (x) =>
        x.id === body.template ||
        (typeof body.template === "string" && x.name.toLowerCase() === body.template.toLowerCase()),
    );
    if (t) {
      base = t.config;
      templateId = t.id;
    } else
      say(
        `No template called ${JSON.stringify(body.template)}. ${
          ctx.choices.templates.length
            ? `Templates: ${ctx.choices.templates.map((x) => x.name).join(", ")}.`
            : "There are no templates yet."
        }`,
      );
  }

  const keys = (value: unknown, what: string, library: readonly string[]): void => {
    if (!Array.isArray(value) || value.some((k) => typeof k !== "string")) {
      say(`\`${what}\` must be a list of keys.`);
      return;
    }
    const unknown = (value as string[]).filter((k) => !library.includes(k));
    if (unknown.length)
      say(`Unknown \`${what}\`: ${unknown.join(", ")}. Use: ${library.join(", ")}.`);
  };
  for (const key of ["styles", "voices", "music"] as const)
    if (body[key] !== undefined) keys(body[key], key, ctx.choices[key]);

  if (body.posts !== undefined) {
    if (!Array.isArray(body.posts))
      say("`posts` must be a list with one rule per post of the day.");
    else {
      if (body.posts.length > postsPerDay)
        say(`\`posts\` has ${body.posts.length} rules for ${postsPerDay} posts a day.`);
      (body.posts as unknown[]).forEach((p, i) => {
        const name = `posts[${i}]`;
        if (!isRecord(p)) {
          say(`\`${name}\` must be an object like {"look": "3d"}.`);
          return;
        }
        for (const k of Object.keys(p))
          if (!POST_FIELDS.includes(k))
            say(`\`${name}.${k}\` isn't a field. Use: ${POST_FIELDS.join(", ")}.`);
        if (p.format !== undefined && !(CONTENT_FORMATS as readonly unknown[]).includes(p.format))
          say(`\`${name}.format\` must be "video" or "carousel".`);
        if (p.look !== undefined && !["any", "2d", "3d"].includes(p.look as string))
          say(`\`${name}.look\` must be "any", "2d" or "3d".`);
        if (p.styles !== undefined) {
          keys(p.styles, `${name}.styles`, ctx.choices.styles);
          if (Array.isArray(p.styles) && (p.look === "2d" || p.look === "3d")) {
            const wrong = p.styles.filter((s) => typeof s === "string" && styleLook(s) !== p.look);
            if (wrong.length)
              say(`\`${name}\`: ${wrong.join(", ")} isn't ${p.look.toUpperCase()}.`);
          }
        }
        if (p.genre !== undefined && p.genre !== null)
          if (typeof p.genre !== "string" || !cleanGenre(p.genre))
            say(`\`${name}.genre\` must be a genre such as "explainer".`);
      });
    }
  }
  if (body.genre_mix !== undefined && !Array.isArray(body.genre_mix))
    say('`genre_mix` must be a list like [{"genre": "explainer", "weight": 2}].');
  if (body.rules !== undefined && typeof body.rules !== "string") say("`rules` must be text.");
  if (body.references !== undefined && !Array.isArray(body.references))
    say('`references` must be a list like [{"url": "https://…", "note": "…"}].');
  if (body.dry_run !== undefined && typeof body.dry_run !== "boolean")
    say("`dry_run` must be true or false.");
  if (
    body.tags !== undefined &&
    (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== "string"))
  )
    say("`tags` must be a list of strings.");

  const windowStart = time("window_start", "09:00");
  const windowEnd = time("window_end", "21:00");
  const leadMinutes = whole("lead_minutes", 180, 30, 2880);
  const maxParallel = whole("max_parallel", 3, 1, 10);
  if (problems.length) return { ok: false, problems };

  const first = accounts[0];
  const label = first?.kind === "handle" ? ` on @${first.handle}` : "";
  return {
    ok: true,
    value: {
      name:
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim()
          : `${postsPerDay} a day${label}`,
      accounts,
      startsAt,
      endsAt,
      postsPerDay,
      windowStart,
      windowEnd,
      leadMinutes,
      maxParallel,
      approval: approval as Approval,
      tags: (body.tags as string[] | undefined) ?? [],
      templateId,
      dryRun: body.dry_run === true,
      // parseConfig tidies what was checked above; what isn't sent comes from the template.
      config: parseConfig({
        ...base,
        ...(body.posts !== undefined ? { pattern: body.posts } : {}),
        ...(body.genre_mix !== undefined ? { genreMix: body.genre_mix } : {}),
        ...(body.styles !== undefined ? { styles: body.styles } : {}),
        ...(body.voices !== undefined ? { voices: body.voices } : {}),
        ...(body.music !== undefined ? { music: body.music } : {}),
        ...(body.references !== undefined ? { references: body.references } : {}),
        ...(body.rules !== undefined ? { rules: body.rules } : {}),
      }),
    },
  };
}
