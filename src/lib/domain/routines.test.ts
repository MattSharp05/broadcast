import { STRUCTURE_IDS, structureRotationIssues } from "./factory/structures";
import { describe, expect, it } from "vitest";
import { HOOK_WORDS_MAX } from "./factory/hook-types";
import {
  eventLabel,
  outcomeLine,
  slotCounts,
  slotOutcome,
  genreMixLabel,
  routineAbout,
  cadenceLabel,
  duplicateOf,
  fakePlan,
  genreSequence,
  layoutSlots,
  isLate,
  missedSlots,
  mixCounts,
  nextForBuild,
  parseReview,
  fromLocalInput,
  toLocalInput,
  parseConfig,
  planIssues,
  postTimeFor,
  routineFinished,
  scheduleIssues,
  slotsToStart,
  daysLater,
  ANY_POST,
  ruleFor,
  ruleLabel,
  allowedStyles,
  type ScheduleInput,
  type SlotState,
  type SlotStatus,
} from "./routines";

const base: ScheduleInput = {
  startsAt: new Date("2026-11-26T00:00:00Z"),
  endsAt: new Date("2026-11-29T00:00:00Z"),
  postsPerDay: 10,
  windowStart: "09:00",
  windowEnd: "19:00",
  timezone: "UTC",
  accountIds: ["a"],
  leadMinutes: 180,
};

describe("layoutSlots", () => {
  it("spreads posts evenly over each day of the window", () => {
    const slots = layoutSlots(base);
    expect(slots).toHaveLength(30);
    expect(slots[0]?.postAt.toISOString()).toBe("2026-11-26T09:00:00.000Z");
    expect(slots[1]?.postAt.toISOString()).toBe("2026-11-26T10:00:00.000Z");
    expect(slots[9]?.postAt.toISOString()).toBe("2026-11-26T18:00:00.000Z");
    expect(slots[10]?.postAt.toISOString()).toBe("2026-11-27T09:00:00.000Z");
    expect(slots[0]?.buildAt.toISOString()).toBe("2026-11-26T06:00:00.000Z");
  });

  it("keeps only times inside the time frame", () => {
    const slots = layoutSlots({ ...base, startsAt: new Date("2026-11-26T15:30:00Z") });
    expect(slots[0]?.postAt.toISOString()).toBe("2026-11-26T16:00:00.000Z");
    expect(slots).toHaveLength(3 + 20);
  });

  it("interleaves accounts so positions follow time", () => {
    const slots = layoutSlots({ ...base, accountIds: ["a", "b"], postsPerDay: 2 });
    expect(slots.map((s) => s.accountId).slice(0, 4)).toEqual(["a", "b", "a", "b"]);
    expect(slots.map((s) => s.position)).toEqual(slots.map((_, i) => i + 1));
  });

  it("uses the workspace timezone", () => {
    const slots = layoutSlots({
      ...base,
      timezone: "Europe/Madrid",
      postsPerDay: 1,
      startsAt: new Date("2026-11-26T00:00:00Z"),
      endsAt: new Date("2026-11-27T00:00:00Z"),
    });
    expect(slots.map((s) => s.postAt.toISOString())).toEqual(["2026-11-26T08:00:00.000Z"]);
  });

  it("can post every hour all day", () => {
    const slots = layoutSlots({
      ...base,
      postsPerDay: 24,
      windowStart: "00:00",
      windowEnd: "24:00",
      endsAt: new Date("2026-11-28T00:00:00Z"),
    });
    expect(slots).toHaveLength(48);
    expect(slots[23]?.postAt.toISOString()).toBe("2026-11-26T23:00:00.000Z");
  });
});

describe("scheduleIssues", () => {
  it("accepts a sensible routine", () => {
    expect(scheduleIssues(base)).toEqual([]);
  });
  it("refuses more posts a day than the quota leaves", () => {
    expect(scheduleIssues({ ...base, postsPerDay: 30 })[0]?.field).toBe("postsPerDay");
  });
  it("refuses a window that ends before it starts, and no accounts", () => {
    const fields = scheduleIssues({ ...base, windowStart: "20:00", accountIds: [] }).map(
      (i) => i.field,
    );
    expect(fields).toEqual(["windowEnd", "accounts"]);
  });
});

describe("cadenceLabel", () => {
  it("says how often a post goes out", () => {
    expect(cadenceLabel(10, "09:00", "21:00")).toBe("Every 1 h 12 min");
    expect(cadenceLabel(24, "00:00", "24:00")).toBe("Every 1 h");
    expect(cadenceLabel(1, "09:00", "21:00")).toBe("Once a day");
  });
});

describe("genre mix", () => {
  const mix = [
    { genre: "brainteaser", weight: 2 },
    { genre: "explainer", weight: 3 },
  ];
  it("splits videos by weight", () => {
    expect(Object.fromEntries(mixCounts(mix, 10))).toEqual({ brainteaser: 4, explainer: 6 });
    const seven = mixCounts(mix, 7);
    expect((seven.get("brainteaser") ?? 0) + (seven.get("explainer") ?? 0)).toBe(7);
  });
  it("interleaves genres", () => {
    const seq = genreSequence(mix, 5);
    expect(seq.filter((g) => g === "explainer")).toHaveLength(3);
    expect(seq.slice(0, 2).sort()).toEqual(["brainteaser", "explainer"]);
  });
  it("has no genres without a mix", () => {
    expect(genreSequence([], 2)).toEqual([null, null]);
  });
});

describe("duplicateOf", () => {
  const past = [
    { title: "Why the sky is blue", idea: "Rayleigh scattering of sunlight in the air." },
    { title: "How tides work", idea: "The moon's gravity pulls the oceans." },
  ];
  it("finds the same title or the same idea", () => {
    expect(duplicateOf({ title: "why the sky is blue", idea: "x" }, past)?.title).toBe(
      "Why the sky is blue",
    );
    expect(
      duplicateOf(
        { title: "The blue sky", idea: "Sunlight scattering in the air makes the sky blue." },
        past,
      )?.title,
    ).toBe("Why the sky is blue");
  });
  it("lets a new idea through", () => {
    expect(
      duplicateOf(
        { title: "How noise cancelling works", idea: "Mirror waves cancel sound." },
        past,
      ),
    ).toBeNull();
  });
});

describe("planIssues", () => {
  const libraries = { styles: ["handmade-2d", "luminous-3d"], voices: ["v1", "v2"], music: ["m1"] };
  const config = parseConfig({ voices: ["v1"], genreMix: [{ genre: "explainer", weight: 1 }] });
  const brief = (over: Record<string, unknown> = {}) => ({
    title: "How noise cancelling works",
    idea: "Headphones play the mirror wave of outside sound so it cancels out.",
    genre: "explainer",
    hook: "Sound vs sound.",
    hookTechnique: "hidden-mechanism",
    structure: "question-investigation-mechanism",
    style: "handmade-2d",
    voiceKey: "v1",
    musicKey: "m1",
    notes: "",
    ...over,
  });
  it("accepts a complete plan", () => {
    expect(
      planIssues({
        slotIds: ["s1"],
        briefs: [{ slotId: "s1", brief: brief() }],
        config,
        libraries,
        past: [],
      }),
    ).toEqual([]);
  });
  it("refuses a hook over HOOK_WORDS_MAX words (the hook rules' number)", () => {
    const issues = (hook: string) =>
      planIssues({
        slotIds: ["s1"],
        briefs: [{ slotId: "s1", brief: brief({ hook }) }],
        config,
        libraries,
        past: [],
      }).map((i) => i.message);
    const twelve = "One two three four five six seven eight nine ten eleven twelve.";
    expect(HOOK_WORDS_MAX).toBe(12);
    expect(issues(twelve)).toEqual([]);
    expect(issues(`${twelve} Thirteen.`)).toEqual([
      "hook is 13 words; keep it to 12 or fewer (the first spoken line).",
    ]);
  });
  it("reports missing slots, disallowed keys and repeats", () => {
    const issues = planIssues({
      slotIds: ["s1", "s2", "s3"],
      briefs: [
        { slotId: "s1", brief: brief({ voiceKey: "v2" }) },
        { slotId: "s2", brief: brief({ title: "Noise cancelling, how it works" }) },
      ],
      config,
      libraries,
      past: [],
    }).map((i) => `${i.slotId}: ${i.message.split(".")[0]}`);
    expect(issues).toEqual([
      's1: voice_key "v2" isn\'t allowed',
      's2: Repeats another slot in this plan: "How noise cancelling works"',
      "s3: This slot has no brief",
    ]);
  });
  it("requires an allowed hook technique, the creator formulas with an avatar", () => {
    const msgs = (b: ReturnType<typeof brief>, cfg = config) =>
      planIssues({
        slotIds: ["s1"],
        briefs: [{ slotId: "s1", brief: b }],
        config: cfg,
        libraries,
        past: [],
      }).map((i) => i.message.split(":")[0]);
    expect(msgs(brief({ hookTechnique: "" }))).toEqual(["hook_technique is required"]);
    expect(msgs(brief({ hookTechnique: "cost-confession" }))).toEqual([
      'hook_technique "cost-confession" isn\'t allowed. Use one of',
    ]);
    const avatar = parseConfig({ voices: ["v1"], useAvatar: true });
    expect(msgs(brief({ hookTechnique: "cost-confession" }), avatar)).toEqual([]);
    expect(msgs(brief({ hookTechnique: "refutation" }), avatar)).toHaveLength(1);
  });
  it("rotates hook techniques per account when it knows the slots", () => {
    const ideas = [
      "Why ice floats on water",
      "How magnets pull metal",
      "Why the moon has phases",
      "How bees find flowers",
      "Why bread goes stale fast",
      "How a fridge stays cold",
    ];
    const techs = [
      "refutation",
      "refutation",
      "gap-question",
      "refutation",
      "hidden-mechanism",
      "mystery",
    ];
    const slots = ideas.map((_, i) => ({ id: `s${i}`, accountId: i < 3 ? "a" : "b", position: i }));
    const issues = planIssues({
      slotIds: slots.map((s) => s.id),
      slots,
      briefs: slots.map((s, i) => ({
        slotId: s.id,
        brief: brief({
          title: ideas[i],
          idea: `${ideas[i]}: what really happens, step by step.`,
          hookTechnique: techs[i],
          structure: STRUCTURE_IDS[i],
        }),
      })),
      config,
      libraries,
      past: [],
    }).map((i) => `${i.slotId}: ${i.message.split(":")[0]}`);
    expect(issues).toEqual([
      's1: hook_technique "refutation" follows itself on this account',
      's3: hook_technique "refutation" is on 3 of 6 slots (at most 2)',
    ]);
  });
  it("requires an allowed structure and rotates structures per account", () => {
    const one = (b: ReturnType<typeof brief>) =>
      planIssues({
        slotIds: ["s1"],
        briefs: [{ slotId: "s1", brief: b }],
        config,
        libraries,
        past: [],
      }).map((i) => i.message.split(":")[0]);
    expect(one(brief({ structure: "" }))).toEqual(["structure is required"]);
    expect(one(brief({ structure: "hero-journey" }))).toEqual([
      'structure "hero-journey" isn\'t allowed. Use one of',
    ]);
    const ideas = [
      "Why ice floats on water",
      "How magnets pull metal",
      "Why the moon has phases",
      "How bees find flowers",
      "Why bread goes stale fast",
      "How a fridge stays cold",
    ];
    const techs = [
      "refutation",
      "gap-question",
      "mystery",
      "refutation",
      "hidden-mechanism",
      "mystery",
    ];
    const structures = [
      "before-mechanism-after",
      "before-mechanism-after",
      "comparison-insight-conclusion",
      "before-mechanism-after",
      "mystery-explanation-payoff",
      "unexpected-fact-cause-implication",
    ];
    const slots = ideas.map((_, i) => ({ id: `s${i}`, accountId: i < 3 ? "a" : "b", position: i }));
    const issues = planIssues({
      slotIds: slots.map((s) => s.id),
      slots,
      briefs: slots.map((s, i) => ({
        slotId: s.id,
        brief: brief({
          title: ideas[i],
          idea: `${ideas[i]}: what really happens, step by step.`,
          hookTechnique: techs[i],
          structure: structures[i],
        }),
      })),
      config,
      libraries,
      past: [],
    }).map((i) => `${i.slotId}: ${i.message.split(":")[0]}`);
    expect(issues).toEqual([
      's1: structure "before-mechanism-after" follows itself on this account',
      's3: structure "before-mechanism-after" is on 3 of 6 slots (at most 2)',
    ]);
  });
});

describe("running", () => {
  const now = new Date("2026-11-26T12:00:00Z");
  const slot = (
    id: string,
    status: SlotState["status"],
    postAt: string,
    buildAt: string,
  ): SlotState => ({
    id,
    status,
    postAt: new Date(postAt),
    buildAt: new Date(buildAt),
  });
  it("starts due slots, earliest first, within the parallel limit", () => {
    const slots = [
      slot("b", "planned", "2026-11-26T15:00:00Z", "2026-11-26T12:00:00Z"),
      slot("a", "planned", "2026-11-26T14:00:00Z", "2026-11-26T11:00:00Z"),
      slot("later", "planned", "2026-11-26T20:00:00Z", "2026-11-26T17:00:00Z"),
      slot("x", "building", "2026-11-26T13:00:00Z", "2026-11-26T10:00:00Z"),
    ];
    expect(slotsToStart({ slots, now, maxParallel: 2 }).map((s) => s.id)).toEqual(["a"]);
    expect(slotsToStart({ slots, now, maxParallel: 3 }).map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("misses only slots never started; a video still building or waiting is never dropped", () => {
    const slots = [
      slot("unstarted", "planned", "2026-11-26T11:40:00Z", "2026-11-26T08:40:00Z"),
      slot("grace", "planned", "2026-11-26T11:50:00Z", "2026-11-26T08:50:00Z"),
      slot("slow", "building", "2026-11-26T09:00:00Z", "2026-11-26T06:00:00Z"),
      slot("waiting", "review", "2026-11-26T09:00:00Z", "2026-11-26T06:00:00Z"),
      slot("done", "posted", "2026-11-26T10:00:00Z", "2026-11-26T07:00:00Z"),
    ];
    expect(missedSlots(slots, now).map((s) => s.id)).toEqual(["unstarted"]);
  });
  it("posts at the slot, or a minute from now when the video was ready late", () => {
    const soon = new Date(now.getTime() + 60_000);
    expect(postTimeFor(new Date("2026-11-26T13:00:00Z"), now).toISOString()).toBe(
      "2026-11-26T13:00:00.000Z",
    );
    expect(postTimeFor(new Date("2026-11-26T11:50:00Z"), now)).toEqual(soon);
    expect(postTimeFor(new Date("2026-11-26T06:00:00Z"), now)).toEqual(soon);
    expect(isLate(new Date("2026-11-26T11:50:00Z"), now)).toBe(false);
    expect(isLate(new Date("2026-11-26T11:00:00Z"), now)).toBe(true);
  });
  it("is finished once every slot is final", () => {
    expect(routineFinished([{ status: "posted" }, { status: "missed" }])).toBe(true);
    expect(routineFinished([{ status: "posted" }, { status: "scheduled" }])).toBe(false);
  });
});

describe("fakePlan", () => {
  it("follows the mix, rotates voices and avoids past ideas", () => {
    const plan = fakePlan({
      slotIds: ["s1", "s2", "s3", "s4"],
      config: parseConfig({
        voices: ["v1", "v2"],
        genreMix: [
          { genre: "brainteaser", weight: 1 },
          { genre: "explainer", weight: 1 },
        ],
      }),
      libraries: { styles: ["handmade-2d"], voices: ["v1", "v2", "v3"], music: ["m1"] },
      past: [{ title: "Why the sky is blue", idea: "" }],
    });
    expect(plan.map((p) => p.brief.voiceKey)).toEqual(["v1", "v2", "v1", "v2"]);
    expect(plan.filter((p) => p.brief.genre === "brainteaser")).toHaveLength(2);
    expect(plan.some((p) => p.brief.title === "Why the sky is blue")).toBe(false);
    expect(new Set(plan.map((p) => p.brief.structure)).size).toBe(4);
  });
  it("rotates structures per account so its own plan passes the rotation check", () => {
    const slots = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      accountId: ["a", "b", "c"][i % 3] ?? "a",
      position: i,
    }));
    const plan = fakePlan({
      slotIds: slots.map((s) => s.id),
      slotAccounts: slots.map((s) => s.accountId),
      config: parseConfig({}),
      libraries: { styles: ["handmade-2d"], voices: ["v1"], music: ["m1"] },
      past: [],
    });
    expect(plan.every((p) => STRUCTURE_IDS.includes(p.brief.structure))).toBe(true);
    expect(
      structureRotationIssues(
        slots.map((s, i) => ({
          slotId: s.id,
          accountId: s.accountId,
          position: s.position,
          structure: plan[i]?.brief.structure ?? "",
        })),
      ),
    ).toEqual([]);
  });
});

describe("parseConfig", () => {
  it("drops junk and bounds lists", () => {
    const c = parseConfig({
      references: [
        { url: "https://www.instagram.com/reel/abc", note: "pacing" },
        { url: "not a url" },
      ],
      genreMix: [
        { genre: "Brain Teaser", weight: 2 },
        { genre: "", weight: 1 },
      ],
      rules: "  test three voices ",
      useAvatar: "yes",
    });
    expect(c.references).toEqual([{ url: "https://www.instagram.com/reel/abc", note: "pacing" }]);
    expect(c.genreMix).toEqual([{ genre: "brain-teaser", weight: 2 }]);
    expect(c.rules).toBe("test three voices");
    expect(c.useAvatar).toBe(false);
  });
});

describe("nextForBuild", () => {
  const base = { failedStep: null, waitingStep: null, review: null, retries: 0 } as const;
  it("finishes a ready video that passed (or sent no) review", () => {
    expect(nextForBuild({ ...base, productionStatus: "ready" }).kind).toBe("finish");
    expect(
      nextForBuild({ ...base, productionStatus: "ready", review: { passed: true, notes: [] } })
        .kind,
    ).toBe("finish");
  });
  it("redoes the render once after a failed self-review, then gives up", () => {
    const review = { passed: false, notes: ["Title cut off at 0:03."] };
    expect(nextForBuild({ ...base, productionStatus: "ready", review })).toEqual({
      kind: "retry",
      step: "render",
      note: "Fix what your check found: Title cut off at 0:03.",
    });
    expect(nextForBuild({ ...base, productionStatus: "ready", review, retries: 1 }).kind).toBe(
      "fail",
    );
  });
  it("skips a render whose checks still fail and whose self-review failed: no redo", () => {
    const review = { passed: false, notes: ["Last word cut."] };
    const qaFails = ["timing.lastWord", "sync.captions"];
    const skip = {
      kind: "skip",
      message:
        "Skipped: measured checks still fail after the fix passes (timing.lastWord, sync.captions). Not redone, never posted.",
    };
    expect(nextForBuild({ ...base, productionStatus: "ready", review, qaFails })).toEqual(skip);
    // Skipped on the first render as on a retry.
    expect(
      nextForBuild({ ...base, productionStatus: "ready", review, qaFails, retries: 1 }),
    ).toEqual(skip);
  });
  it("keeps the single redo when the review fails but no check does, and finishes on a passed review", () => {
    const failed = { passed: false, notes: ["Odd frame."] };
    expect(
      nextForBuild({ ...base, productionStatus: "ready", review: failed, qaFails: [] }).kind,
    ).toBe("retry");
    expect(
      nextForBuild({
        ...base,
        productionStatus: "ready",
        review: { passed: true, notes: [] },
        qaFails: ["timing.lastWord"],
      }).kind,
    ).toBe("finish");
  });
  it("retries a failed step once", () => {
    const failedStep = { step: "visuals", message: "Remotion crashed" };
    expect(nextForBuild({ ...base, productionStatus: "failed", failedStep }).kind).toBe("retry");
    expect(nextForBuild({ ...base, productionStatus: "failed", failedStep, retries: 1 }).kind).toBe(
      "fail",
    );
  });
  it("says what a waiting video waits for", () => {
    const next = nextForBuild({
      ...base,
      productionStatus: "waiting",
      waitingStep: { step: "face_quote", message: "Autopilot paused: over the cap." },
    });
    expect(next).toEqual({
      kind: "wait",
      message: "Waiting at face_quote: Autopilot paused: over the cap.",
    });
  });
});

describe("parseReview", () => {
  it("reads the session's check", () => {
    expect(parseReview({ passed: false, notes: ["x", 3] })).toEqual({
      passed: false,
      notes: ["x"],
    });
    expect(parseReview({ notes: [] })).toBeNull();
  });
});

describe("local inputs", () => {
  it("round-trips a datetime-local value in the workspace timezone", () => {
    const at = fromLocalInput("2026-11-26T09:30", "Europe/Madrid");
    expect(at?.toISOString()).toBe("2026-11-26T08:30:00.000Z");
    expect(toLocalInput(at ?? new Date(0), "Europe/Madrid")).toBe("2026-11-26T09:30");
    expect(fromLocalInput("nope", "UTC")).toBeNull();
  });
});

describe("describing a routine", () => {
  it("labels the genre mix", () => {
    expect(
      genreMixLabel([
        { genre: "explainer", weight: 3 },
        { genre: "brainteaser", weight: 2 },
      ]),
    ).toBe("Explainer 60%, brainteaser 40%");
    expect(genreMixLabel([])).toBe("");
  });

  it("prefers the template's description, then the start of the rules", () => {
    expect(routineAbout({ templateDescription: " Trip tips. ", rules: "x" })).toBe("Trip tips.");
    expect(routineAbout({ templateDescription: null, rules: "Short  rules.\n" })).toBe(
      "Short rules.",
    );
    const long = `${"First sentence that sets the tone. ".repeat(10)}Last.`;
    const about = routineAbout({ templateDescription: "", rules: long });
    expect(about.length).toBeLessThanOrEqual(240);
    expect(about.endsWith("tone.")).toBe(true);
    const noStops = "word ".repeat(80);
    expect(routineAbout({ templateDescription: null, rules: noStops }).endsWith("word…")).toBe(
      true,
    );
    expect(routineAbout({ templateDescription: null, rules: "" })).toBe("");
  });
});

describe("what happened", () => {
  const counts = (statuses: SlotStatus[]) => slotCounts(statuses.map((status) => ({ status })));

  it("says how many posted, what ended without a post, and what is still to come", () => {
    const c = counts([
      "posted",
      "posted",
      "posted",
      "posted",
      "posted",
      "skipped",
      "skipped",
      "missed",
      "failed",
      "scheduled",
    ]);
    expect(outcomeLine(c, 10)).toBe("5 of 10 posted · 2 skipped · 1 missed · 1 failed · 1 to come");
  });

  it("leaves out what didn't happen", () => {
    expect(outcomeLine(counts(["posted", "posted"]), 2)).toBe("2 of 2 posted");
    expect(outcomeLine(counts(["planned", "open"]), 2)).toBe("0 of 2 posted · 2 to come");
  });

  it("sorts every status into posted, not posted or still to come", () => {
    expect(slotOutcome("posted")).toBe("posted");
    for (const s of ["skipped", "missed", "failed"] as const)
      expect(slotOutcome(s)).toBe("not_posted");
    for (const s of ["open", "planned", "building", "review", "scheduled"] as const)
      expect(slotOutcome(s)).toBe("to_come");
  });

  it("labels an event with its status and reason", () => {
    expect(eventLabel({ kind: "slot", status: "skipped", message: "Its post was removed." })).toBe(
      "Skipped: Its post was removed.",
    );
    expect(eventLabel({ kind: "routine", status: "paused", message: null })).toBe("Routine paused");
    expect(eventLabel({ kind: "error", status: null, message: "boom" })).toBe("Error: boom");
  });
});

describe("rules per post of the day (ADR 0014)", () => {
  const config = parseConfig({
    styles: ["handmade-2d", "luminous-3d", "motion-graphics"],
    voices: ["v1"],
    genreMix: [{ genre: "explainer", weight: 1 }],
    pattern: [{ look: "3d" }, { look: "2d" }, { look: "3d" }, {}, { format: "carousel" }],
  });
  const libraries = {
    styles: ["handmade-2d", "luminous-3d", "motion-graphics"],
    voices: ["v1"],
    music: ["m1"],
  };

  it("numbers the posts of each day, also when the first day starts late", () => {
    const slots = layoutSlots({
      ...base,
      postsPerDay: 5,
      startsAt: new Date("2026-11-26T12:00:00Z"),
      endsAt: new Date("2026-11-28T00:00:00Z"),
    });
    // 09:00, 11:00, 13:00, 15:00, 17:00: the first two of day one have passed.
    expect(slots.map((s) => s.postOfDay)).toEqual([2, 3, 4, 0, 1, 2, 3, 4]);
  });

  it("gives two accounts the same rule at the same time", () => {
    const slots = layoutSlots({ ...base, postsPerDay: 2, accountIds: ["a", "b"] }).slice(0, 4);
    expect(slots.map((s) => [s.accountId, s.postOfDay])).toEqual([
      ["a", 0],
      ["b", 0],
      ["a", 1],
      ["b", 1],
    ]);
  });

  it("says what each post is; the list starts over when it runs out", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => ruleLabel(ruleFor(config, i)))).toMatchInlineSnapshot(`
      [
        "3D video",
        "2D video",
        "3D video",
        "Any video",
        "Any carousel",
        "3D video",
      ]
    `);
  });

  it("limits the styles to the look", () => {
    expect(allowedStyles(config, ruleFor(config, 0), libraries.styles)).toEqual(["luminous-3d"]);
    expect(allowedStyles(config, ruleFor(config, 1), libraries.styles)).toEqual([
      "handmade-2d",
      "motion-graphics",
    ]);
  });

  it("reads junk as no rule", () => {
    expect(
      parseConfig({ pattern: [{ look: "4d", format: "podcast", styles: 3 }] }).pattern,
    ).toEqual([ANY_POST]);
    expect(parseConfig({}).pattern).toEqual([]);
  });

  it("the fake plan keeps every rule, and planIssues refuses one that's broken", () => {
    const slots = layoutSlots({ ...base, postsPerDay: 5 }).slice(0, 5);
    const slotIds = slots.map((s) => String(s.position));
    const slotPosts = slots.map((s) => s.postOfDay);
    const briefs = fakePlan({ slotIds, slotPosts, config, libraries, past: [] });
    const check = {
      slotIds,
      config,
      libraries,
      past: [],
      slots: slots.map((s) => ({ ...s, id: String(s.position) })),
    };
    expect(planIssues({ ...check, briefs })).toEqual([]);
    expect(briefs.slice(0, 3).map((b) => b.brief.style)).toEqual([
      "luminous-3d",
      expect.stringMatching(/handmade-2d|motion-graphics/),
      "luminous-3d",
    ]);
    const broken = briefs.map((b, i) =>
      i === 0 ? { ...b, brief: { ...b.brief, style: "handmade-2d" } } : b,
    );
    expect(planIssues({ ...check, briefs: broken })).toMatchObject([{ slotId: "1" }]);
  });
});

describe("daysLater", () => {
  it("keeps the wall-clock time over a clock change", () => {
    // London leaves summer time on 25 October 2026.
    expect(daysLater(new Date("2026-10-23T11:00:00Z"), 5, "Europe/London").toISOString()).toBe(
      "2026-10-28T12:00:00.000Z",
    );
    expect(daysLater(new Date("2026-11-05T22:14:00Z"), 5, "UTC").toISOString()).toBe(
      "2026-11-10T22:14:00.000Z",
    );
  });
});
