import type { Json } from "@/lib/db/types";
import {
  fakePlan,
  layoutSlots,
  parseConfig,
  type RoutineConfig,
  type SlotStatus,
} from "@/lib/domain/routines";
import { stableUuid } from "@/lib/hash";
import { HOUR_MS, baseSeed } from "./factory";
import type { SandboxSeed, Scenario } from "./types";

/**
 * Routine scenarios (ADR 0009). The fake planner and the fake runner do the planning and the
 * building at once, so a whole routine (plan, build, review, schedule) can be QA'd on production.
 */

const TIMEZONE = "Europe/London";
const MINUTE_MS = 60_000;

export const ROUTINE_CONFIG: RoutineConfig = parseConfig({
  references: [
    {
      url: "https://www.instagram.com/reel/C0aBcDeFgHi/",
      note: "Pacing: a new beat every 2 seconds.",
    },
  ],
  styles: ["handmade-2d", "motion-graphics"],
  genreMix: [
    { genre: "brainteaser", weight: 2 },
    { genre: "explainer", weight: 3 },
  ],
  voices: ["design-m2", "r3-f03"],
  music: ["floating-cities", "wallpaper"],
  rules: "Short and punchy: under 40 seconds. Brainteasers pause 3 seconds before the answer.",
});

const LIBRARIES = {
  styles: ["handmade-2d", "motion-graphics"],
  voices: ["design-m2", "r3-f03"],
  music: ["floating-cities", "wallpaper"],
};

/** The page of a routine scenario's routine. */
export function routinePage(name: string): string {
  return `/routines/${stableUuid(name, "routine", "weekend")}`;
}

function withTemplate(name: string, now: Date) {
  const { seed, id } = baseSeed(name, now);
  seed.timezone = TIMEZONE;
  const templateId = id("template", "teasers");
  seed.factory.routineTemplates.push({
    id: templateId,
    name: "Brainteasers and explainers",
    description: "Two brainteasers for every three explainers, two voices compared.",
    config: ROUTINE_CONFIG as unknown as NonNullable<Json>,
  });
  return { seed, id, templateId };
}

/**
 * A routine on @codingjourney: every 2 hours, all day, for a day and a half from about now. Its
 * first two slots are inside the 4-hour lead time, so they build as soon as it runs.
 */
export function routineSeed(
  name: string,
  now: Date,
  opts: { status: "draft" | "planned" | "running"; approval: "auto" | "review"; past?: boolean },
): SandboxSeed {
  const { seed, id, templateId } = withTemplate(name, now);
  const routineId = id("routine", "weekend");
  const accountId = id("account", "cj");
  // Past slots (posted, missed, failed) only when the routine started earlier.
  const startsAt = new Date(
    Math.floor(now.getTime() / HOUR_MS) * HOUR_MS + (opts.past ? -6 * HOUR_MS : HOUR_MS),
  );
  const endsAt = new Date(startsAt.getTime() + 36 * HOUR_MS);
  const input = {
    startsAt,
    endsAt,
    postsPerDay: 12,
    windowStart: "00:00",
    windowEnd: "24:00",
    timezone: TIMEZONE,
    accountIds: [accountId],
    // Four hours: the first two slots are already due when the scenario loads.
    leadMinutes: 240,
  };
  seed.factory.routines.push({
    id: routineId,
    template_id: templateId,
    name: "Weekend on @codingjourney",
    status: opts.status,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    posts_per_day: input.postsPerDay,
    window_start: input.windowStart,
    window_end: input.windowEnd,
    lead_minutes: input.leadMinutes,
    max_parallel: 2,
    approval: opts.approval,
    budget_usd: 10,
    config: ROUTINE_CONFIG as unknown as NonNullable<Json>,
    tags: ["Weekend test"],
    planned_at: opts.status === "draft" ? null : new Date(now.getTime() - HOUR_MS).toISOString(),
    approved_at:
      opts.status === "running" ? new Date(now.getTime() - 7 * HOUR_MS).toISOString() : null,
  });
  seed.factory.routineAccounts.push({ routine_id: routineId, account_id: accountId });

  const slots = layoutSlots(input);
  const slotId = (position: number) => id("slot", String(position));
  const plan = fakePlan({
    slotIds: slots.map((s) => slotId(s.position)),
    config: ROUTINE_CONFIG,
    libraries: LIBRARIES,
    past: [],
  });
  for (const s of slots) {
    const brief = plan.find((p) => p.slotId === slotId(s.position))?.brief ?? null;
    let status: SlotStatus = opts.status === "draft" ? "open" : "planned";
    let message: string | null = null;
    // Past slots of a running routine, for the page to show every state.
    if (opts.past && s.postAt < now) {
      const age = (now.getTime() - s.postAt.getTime()) / MINUTE_MS;
      if (age > 4 * 60) status = "posted";
      else if (age > 2 * 60) {
        status = "missed";
        message = "Not ready in time. The video stays in the Content Factory.";
      } else {
        status = "failed";
        message = "The video failed at render: Remotion crashed twice.";
      }
    }
    seed.factory.routineSlots.push({
      id: slotId(s.position),
      routine_id: routineId,
      account_id: s.accountId,
      position: s.position,
      post_at: s.postAt.toISOString(),
      build_at: s.buildAt.toISOString(),
      brief:
        status === "open" || !brief
          ? null
          : {
              title: brief.title,
              idea: brief.idea,
              genre: brief.genre,
              hook: brief.hook,
              hook_technique: brief.hookTechnique,
              structure: brief.structure,
              style: brief.style,
              voice_key: brief.voiceKey,
              music_key: brief.musicKey,
              notes: brief.notes,
            },
      status,
      message,
    });
  }
  return seed;
}

export const routineTemplate: Scenario = {
  name: "routine-template",
  description:
    "Two accounts and a saved routine template (brainteasers and explainers, two voices).",
  page: "/routines",
  build: ({ now }) => withTemplate("routine-template", now).seed,
};

export const routineDraft: Scenario = {
  name: "routine-draft",
  description: "A saved routine on @codingjourney, every 2 hours for 36 hours, not planned yet.",
  page: routinePage("routine-draft"),
  build: ({ now }) => routineSeed("routine-draft", now, { status: "draft", approval: "review" }),
};

export const routinePlanned: Scenario = {
  name: "routine-planned",
  description: "A routine whose plan is ready to approve; finished videos wait for approval.",
  page: routinePage("routine-planned"),
  build: ({ now }) =>
    routineSeed("routine-planned", now, { status: "planned", approval: "review" }),
};

export const routineRunning: Scenario = {
  name: "routine-running",
  description:
    "A running routine that posts automatically: past slots posted, missed and failed, the next ones due.",
  page: routinePage("routine-running"),
  build: ({ now }) =>
    routineSeed("routine-running", now, { status: "running", approval: "auto", past: true }),
};

/**
 * A finished routine that posted 5 of its 10 videos, like the first live weekend: the other five
 * were skipped (checks kept failing; a post removed), missed (the routine was paused over budget)
 * or failed (a render crashed twice), and the builder hit an error once. For "What happened".
 */
/** A slot's story: its final status and reason, and its earlier steps (minutes from its post). */
interface Story {
  status: SlotStatus;
  message: string | null;
  before: [number, string, string][];
}

export function routineDoneSeed(name: string, now: Date): SandboxSeed {
  const { seed, id, templateId } = withTemplate(name, now);
  const routineId = id("routine", "weekend");
  const accountId = id("account", "cj");
  const day = 24 * HOUR_MS;
  // Two days, five posts a day, ending this morning.
  const startsAt = new Date(Math.floor(now.getTime() / day) * day - 2 * day);
  const endsAt = new Date(startsAt.getTime() + 2 * day);
  const input = {
    startsAt,
    endsAt,
    postsPerDay: 5,
    windowStart: "09:00",
    windowEnd: "21:00",
    timezone: TIMEZONE,
    accountIds: [accountId],
    leadMinutes: 240,
  };
  const iso = (d: Date) => d.toISOString();
  const later = (d: Date, minutes: number) => new Date(d.getTime() + minutes * MINUTE_MS);
  seed.factory.routines.push({
    id: routineId,
    template_id: templateId,
    name: "Weekend on @codingjourney",
    status: "done",
    starts_at: iso(startsAt),
    ends_at: iso(endsAt),
    posts_per_day: input.postsPerDay,
    window_start: input.windowStart,
    window_end: input.windowEnd,
    lead_minutes: input.leadMinutes,
    max_parallel: 2,
    approval: "auto",
    budget_usd: 10,
    config: ROUTINE_CONFIG as unknown as NonNullable<Json>,
    tags: ["Weekend test"],
    planned_at: iso(later(startsAt, -10 * 60)),
    approved_at: iso(later(startsAt, -9 * 60)),
  });
  seed.factory.routineAccounts.push({ routine_id: routineId, account_id: accountId });

  const slots = layoutSlots(input);
  const slotId = (position: number) => id("slot", String(position));
  const plan = fakePlan({
    slotIds: slots.map((s) => slotId(s.position)),
    config: ROUTINE_CONFIG,
    libraries: LIBRARIES,
    past: [],
  });
  const event = (
    at: Date,
    kind: "slot" | "routine" | "error",
    status: string | null,
    message: string | null,
    slot: number | null = null,
  ) => {
    seed.factory.routineEvents.push({
      routine_id: routineId,
      slot_id: slot === null ? null : slotId(slot),
      at: iso(at),
      kind,
      status,
      message,
    });
  };
  event(later(startsAt, -9 * 60), "routine", "running", null);

  // What happened to each slot, by position: its final status and reason, and its earlier steps.
  const started: [number, string, string] = [
    -240,
    "building",
    "A Claude session is making the video.",
  ];
  const stories: Record<number, Story> = {
    3: {
      status: "failed",
      message: "The video failed at render: Remotion crashed twice.",
      before: [
        started,
        [-120, "building", "Automatic retry after: Remotion crashed (out of memory)."],
      ],
    },
    5: {
      status: "skipped",
      message:
        "Skipped: measured checks still fail after the fix passes (caption-safe-area). Not redone, never posted.",
      before: [started, [-90, "building", "Fix what your check found: captions under the UI."]],
    },
    6: {
      status: "missed",
      message: "Its time passed before the video was started (the routine was paused or full).",
      before: [],
    },
    8: {
      status: "skipped",
      message: "Its post was removed.",
      before: [started, [-20, "scheduled", "Scheduled for @codingjourney."]],
    },
    9: {
      status: "missed",
      message: "Its time passed before the video was started (the routine was paused or full).",
      before: [],
    },
  };
  for (const s of slots) {
    const brief = plan.find((p) => p.slotId === slotId(s.position))?.brief ?? null;
    const story: Story = stories[s.position] ?? {
      status: "posted",
      message: null,
      before: [started, [-15, "scheduled", "Scheduled for @codingjourney."]],
    };
    for (const [minutes, status, message] of story.before)
      event(later(s.postAt, minutes), "slot", status, message, s.position);
    seed.factory.routineSlots.push({
      id: slotId(s.position),
      routine_id: routineId,
      account_id: s.accountId,
      position: s.position,
      post_at: iso(s.postAt),
      build_at: iso(s.buildAt),
      brief: brief
        ? {
            title: brief.title,
            idea: brief.idea,
            genre: brief.genre,
            hook: brief.hook,
            hook_technique: brief.hookTechnique,
            structure: brief.structure,
            style: brief.style,
            voice_key: brief.voiceKey,
            music_key: brief.musicKey,
            notes: brief.notes,
          }
        : null,
      status: story.status,
      message: story.message,
    });
    event(
      later(s.postAt, story.status === "missed" ? 16 : story.status === "skipped" ? 0 : 1),
      "slot",
      story.status,
      story.message,
      s.position,
    );
  }
  // The routine paused over budget before slot 6, then ran again; the builder erred once.
  const slot = (position: number) => slots[position - 1]?.postAt ?? startsAt;
  event(
    later(slot(6), -300),
    "routine",
    "paused",
    "Paused: the routine spent its budget ($10.00 of $10.00). Raise it to go on.",
  );
  event(later(slot(9), 30), "routine", "running", null);
  event(later(endsAt, 1), "routine", "done", null);
  event(
    later(slot(8), -19),
    "error",
    null,
    "This video is already queued. Remove the post first, or remake it.",
    8,
  );
  return seed;
}

export const routineDone: Scenario = {
  name: "routine-done",
  description:
    "A finished routine that posted 5 of 10: two skipped, two missed, one failed, with each slot's history.",
  page: routinePage("routine-done"),
  build: ({ now }) => routineDoneSeed("routine-done", now),
};

/**
 * A rule for each post of the day (ADR 0014): five a day for two days, starting now, planned. The
 * last post of the day is an image carousel. The lead time covers the first day, so approving the
 * plan makes videos and a carousel at once.
 */
export function routineRulesSeed(name: string, now: Date): SandboxSeed {
  const { seed, id } = withTemplate(name, now);
  const routineId = id("routine", "weekend");
  const accountId = id("account", "cj");
  const config = parseConfig({
    ...ROUTINE_CONFIG,
    styles: ["handmade-2d", "motion-graphics", "luminous-3d"],
    pattern: [
      { look: "3d" },
      { look: "2d" },
      { look: "3d" },
      { genre: "brainteaser" },
      { format: "carousel", note: "One idea per slide." },
    ],
  });
  const input = {
    startsAt: now,
    endsAt: new Date(now.getTime() + 2 * 24 * HOUR_MS),
    postsPerDay: 5,
    windowStart: "00:00",
    windowEnd: "24:00",
    timezone: TIMEZONE,
    accountIds: [accountId],
    leadMinutes: 1440,
  };
  seed.factory.routines.push({
    id: routineId,
    name: "5 a day on @codingjourney",
    status: "planned",
    starts_at: input.startsAt.toISOString(),
    ends_at: input.endsAt.toISOString(),
    posts_per_day: input.postsPerDay,
    window_start: input.windowStart,
    window_end: input.windowEnd,
    lead_minutes: input.leadMinutes,
    max_parallel: 5,
    approval: "review",
    config: config as unknown as NonNullable<Json>,
    planned_at: now.toISOString(),
  });
  seed.factory.routineAccounts.push({ routine_id: routineId, account_id: accountId });
  const slots = layoutSlots(input);
  const slotId = (position: number) => id("slot", String(position));
  const plan = fakePlan({
    slotIds: slots.map((s) => slotId(s.position)),
    slotPosts: slots.map((s) => s.postOfDay),
    config,
    libraries: { ...LIBRARIES, styles: config.styles },
    past: [],
  });
  for (const [i, s] of slots.entries()) {
    const brief = plan[i]?.brief;
    if (!brief) continue;
    seed.factory.routineSlots.push({
      id: slotId(s.position),
      routine_id: routineId,
      account_id: s.accountId,
      position: s.position,
      post_of_day: s.postOfDay,
      post_at: s.postAt.toISOString(),
      build_at: s.buildAt.toISOString(),
      brief: {
        title: brief.title,
        idea: brief.idea,
        genre: brief.genre,
        hook: brief.hook,
        hook_technique: brief.hookTechnique,
        structure: brief.structure,
        style: brief.style,
        voice_key: brief.voiceKey,
        music_key: brief.musicKey,
        notes: brief.notes,
      },
      status: "planned",
    });
  }
  return seed;
}

export const routineRules: Scenario = {
  name: "routine-rules",
  description:
    "Five posts a day with a rule for each (3D, 2D, 3D, a brainteaser, an image carousel), planned.",
  page: routinePage("routine-rules"),
  build: ({ now }) => routineRulesSeed("routine-rules", now),
};

export const ROUTINE_SCENARIOS: readonly Scenario[] = [
  routineTemplate,
  routineDraft,
  routinePlanned,
  routineRunning,
  routineDone,
  routineRules,
];
