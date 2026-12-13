import type { Json } from "@/lib/db/types";
import { buildRecipe } from "@/lib/domain/factory/recipe";
import { hookLabel } from "@/lib/domain/factory/hook-types";
import {
  AGE_MS,
  SNAPSHOT_AGES,
  accountMediansFor,
  computeRates,
  fakeReading,
  type SnapshotAge,
  type SnapshotCounts,
} from "@/lib/domain/insights";
import { FAKE_PERMALINK_BASE } from "@/lib/providers/fake";
import { HOUR_MS, baseSeed } from "./factory";
import type { SandboxSeed, Scenario } from "./types";

const DAY_MS = 24 * HOUR_MS;

/** Growth of views from the 24 h snapshot to each later one. */
const GROWTH: Record<SnapshotAge, number> = { "24h": 1, "72h": 1.6, "7d": 2.1, "28d": 2.5 };

interface InsightSpec {
  key: string;
  account: "cj" | "maya";
  title: string;
  hook: string;
  technique: string;
  structure: string;
  style: string;
  routine: boolean;
  daysAgo: number;
  /** Views at 24 h. */
  views: number;
  /** Shares per reach, likes per reach. */
  sends: number;
  likes: number;
  /** Seconds watched on average of a 40 s video; null: not reported (watch % shows n/a). */
  avgWatchS: number | null;
  skipRate: number | null;
  followsPer1k: number | null;
  /** The video's length; null shows watch % as n/a. */
  lengthS?: number | null;
}

/** Eight Factory videos on two accounts at every age from 1 to 30 days, with fixed numbers. */
export const INSIGHTS_POSTS: readonly InsightSpec[] = [
  {
    key: "tides",
    account: "maya",
    title: "Why there are two tides a day",
    hook: "The moon pulls the sea. So why two high tides?",
    technique: "mystery",
    structure: "mystery-explanation-payoff",
    style: "realistic-3d",
    routine: false,
    daysAgo: 30,
    views: 4200,
    sends: 0.012,
    likes: 0.06,
    avgWatchS: 24,
    skipRate: 0.31,
    followsPer1k: 3.2,
  },
  {
    key: "ice",
    account: "cj",
    title: "Why ice floats",
    hook: "Almost every solid sinks in its own liquid. Ice doesn't.",
    technique: "counter-intuitive",
    structure: "unexpected-fact-cause-implication",
    style: "luminous-3d",
    routine: true,
    daysAgo: 20,
    views: 2600,
    sends: 0.006,
    likes: 0.05,
    avgWatchS: 19,
    skipRate: 0.38,
    followsPer1k: 1.9,
  },
  {
    key: "brain",
    account: "cj",
    title: "Do we only use 10% of our brain?",
    hook: "You've been told you use 10% of your brain.",
    technique: "refutation",
    structure: "misconception-correction-demo",
    style: "handmade-2d",
    routine: true,
    daysAgo: 10,
    views: 5100,
    sends: 0.018,
    likes: 0.07,
    avgWatchS: 27,
    skipRate: 0.27,
    followsPer1k: 4.1,
  },
  {
    key: "gps",
    account: "maya",
    title: "How GPS knows where you are",
    hook: "Einstein is the reason your map works.",
    technique: "unusual-comparison",
    structure: "question-investigation-mechanism",
    style: "realistic-3d",
    routine: false,
    daysAgo: 9,
    views: 3000,
    sends: 0.009,
    likes: 0.055,
    avgWatchS: null,
    skipRate: null,
    followsPer1k: null,
  },
  {
    key: "noise",
    account: "cj",
    title: "How noise cancelling works",
    hook: "Your headphones fight sound with sound.",
    technique: "hidden-mechanism",
    structure: "before-mechanism-after",
    style: "luminous-3d",
    routine: true,
    daysAgo: 4,
    views: 1800,
    sends: 0.007,
    likes: 0.045,
    avgWatchS: 17,
    skipRate: 0.41,
    followsPer1k: 1.2,
  },
  {
    key: "lightning",
    account: "cj",
    title: "Does lightning strike twice?",
    hook: "Lightning loves a repeat.",
    technique: "refutation",
    structure: "comparison-insight-conclusion",
    style: "handmade-2d",
    routine: true,
    daysAgo: 3.2,
    views: 3900,
    sends: 0.015,
    likes: 0.065,
    avgWatchS: 25,
    skipRate: 0.29,
    followsPer1k: 3.5,
    lengthS: null,
  },
  {
    key: "cats",
    account: "maya",
    title: "Why cats land on their feet",
    hook: "Cats break a rule of physics. Almost.",
    technique: "counter-intuitive",
    structure: "mystery-explanation-payoff",
    style: "luminous-3d",
    routine: false,
    daysAgo: 2,
    views: 2200,
    sends: 0.01,
    likes: 0.05,
    avgWatchS: 21,
    skipRate: 0.34,
    followsPer1k: 2.4,
  },
  {
    key: "sky",
    account: "cj",
    title: "Why the sky is blue",
    hook: "The sky isn't blue. Your eyes are just picky.",
    technique: "refutation",
    structure: "misconception-correction-demo",
    style: "handmade-2d",
    routine: true,
    daysAgo: 1.1,
    views: 2900,
    sends: 0.011,
    likes: 0.058,
    avgWatchS: 23,
    skipRate: 0.33,
    followsPer1k: 2.8,
  },
];

/** A video posted just past 24 h that the next sync snapshots (insights-due only). */
export const INSIGHTS_FRESH = "fresh";

export const INSIGHTS_ROUTINE = "Explainer week";

function countsAt(spec: InsightSpec, age: SnapshotAge): SnapshotCounts {
  const views = Math.round(spec.views * GROWTH[age]);
  const reach = Math.round(views * 0.78);
  return {
    views,
    reach,
    likes: Math.round(reach * spec.likes),
    comments: Math.round(views * 0.004),
    shares: Math.round(reach * spec.sends),
    saves: Math.round(views * 0.008),
    avgWatchS: spec.avgWatchS,
    skipRate: spec.skipRate,
    follows: spec.followsPer1k === null ? null : Math.round((views * spec.followsPer1k) / 1000),
  };
}

function build(name: string, now: Date, opts: { readings: boolean; fresh: boolean }): SandboxSeed {
  const { seed, id } = baseSeed(name, now);
  const routineId = id("routine", "explainers");
  seed.factory.routines.push({
    id: routineId,
    name: INSIGHTS_ROUTINE,
    status: "done",
    starts_at: new Date(now.getTime() - 21 * DAY_MS).toISOString(),
    ends_at: new Date(now.getTime() - DAY_MS).toISOString(),
    posts_per_day: 1,
    approval: "auto",
    tags: [],
  });
  seed.factory.routineAccounts.push({ routine_id: routineId, account_id: id("account", "cj") });

  const specs: InsightSpec[] = [...INSIGHTS_POSTS];
  if (opts.fresh)
    specs.push({
      key: INSIGHTS_FRESH,
      account: "maya",
      title: "How bees find flowers",
      hook: "Bees see a colour you can't.",
      technique: "hidden-mechanism",
      structure: "before-mechanism-after",
      style: "handmade-2d",
      routine: false,
      daysAgo: 25 / 24,
      views: 0,
      sends: 0,
      likes: 0,
      avgWatchS: null,
      skipRate: null,
      followsPer1k: null,
    });

  const snapshotRows: {
    spec: InsightSpec;
    postId: string;
    age: SnapshotAge;
    counts: SnapshotCounts;
  }[] = [];
  for (const spec of specs) {
    const postId = id("post", spec.key);
    const mediaId = id("media", spec.key);
    const accountId = id("account", spec.account);
    const productionId = id("production", spec.key);
    const handle = spec.account === "cj" ? "codingjourney" : "maya.explains";
    const when = new Date(now.getTime() - spec.daysAgo * DAY_MS);
    const iso = when.toISOString();
    const mediaIgId = `fake_media_${name}_${spec.key}`;
    const containerId = `fake_container_${name}_${spec.key}`;
    const permalink = `${FAKE_PERMALINK_BASE}/${handle}/reel/${mediaIgId}`;
    const caption = `${spec.hook} #explained`;
    const lengthS = spec.lengthS === undefined ? 40 : spec.lengthS;
    seed.media.push({
      id: mediaId,
      storage_path: `sandbox/${name}/${spec.key}.mp4`,
      ...(lengthS === null ? {} : { duration_s: lengthS }),
      width: 1080,
      height: 1920,
      bytes: 9_000_000,
      recipe: buildRecipe({
        productionId,
        style: spec.style,
        avatarName: null,
        avatarVersion: null,
        faceModel: null,
        faceShare: null,
        voice: "design-m2",
        music: "floating-cities",
        hook: spec.hook,
        hookTechnique: spec.technique,
        visualHook: "subject-alive",
        structure: spec.structure,
        scriptVersion: 1,
        series: null,
        costUsd: 0,
      }) as unknown as Json,
    });
    seed.fakeContainers.push({
      id: containerId,
      account_id: accountId,
      video_url: `sandbox://${name}/${spec.key}.mp4`,
      caption,
      status_checks: 1,
      media_id: mediaIgId,
      permalink,
      published_at: iso,
    });
    seed.posts.push({
      id: postId,
      account_id: accountId,
      media_id: mediaId,
      caption,
      timing: "queue",
      scheduled_at: iso,
      status: "published",
      attempts: 1,
      published_at: iso,
      container_id: containerId,
      media_ig_id: mediaIgId,
      permalink,
    });
    seed.factory.productions.push({
      id: productionId,
      created_at: new Date(when.getTime() - DAY_MS).toISOString(),
      title: spec.title,
      idea: spec.hook,
      genre: "explainer",
      tags: [],
      style: spec.style,
      compare_styles: false,
      voice_key: "design-m2",
      music_key: "floating-cities",
      account_id: accountId,
      status: "scheduled",
      script: {
        version: 1,
        hook: spec.hook,
        hook_technique: spec.technique,
        visual_hook: "subject-alive",
        structure: spec.structure,
        lines: [
          { id: "l1", text: spec.hook, slot: "hook" },
          { id: "l2", text: `${spec.title}, step by step.` },
          { id: "l3", text: "Follow for the next one." },
        ],
      },
      caption,
      media_id: mediaId,
      post_id: postId,
      routine_id: spec.routine ? routineId : null,
    });
    if (spec.key === INSIGHTS_FRESH) continue;
    const videoId = id("video", spec.key);
    const ages = SNAPSHOT_AGES.filter((a) => now.getTime() - when.getTime() >= AGE_MS[a]);
    const latest = countsAt(spec, ages[ages.length - 1] ?? "24h");
    seed.platformVideos.push({
      id: videoId,
      account_id: accountId,
      platform: "fake",
      external_id: mediaIgId,
      caption,
      permalink,
      published_at: iso,
      views: latest.views,
      reach: latest.reach,
      likes: latest.likes,
      comments: latest.comments,
      shares: latest.shares,
      saves: latest.saves,
      stats_at: now.toISOString(),
      post_id: postId,
    });
    for (const age of ages) {
      const c = countsAt(spec, age);
      snapshotRows.push({ spec, postId, age, counts: c });
      seed.postSnapshots.push({
        id: id("snapshot", spec.key, age),
        post_id: postId,
        video_id: videoId,
        age,
        published_at: iso,
        captured_at: new Date(when.getTime() + AGE_MS[age] + 20 * 60_000).toISOString(),
        views: c.views,
        reach: c.reach,
        likes: c.likes,
        comments: c.comments,
        shares: c.shares,
        saves: c.saves,
        avg_watch_s: c.avgWatchS,
        skip_rate: c.skipRate,
        follows: c.follows,
      });
    }
  }

  if (opts.readings) {
    const withRates = snapshotRows.map((s) => ({
      ...s,
      accountId: s.spec.account,
      rates: computeRates(s.counts, s.spec.lengthS === undefined ? 40 : s.spec.lengthS),
    }));
    const medians = accountMediansFor(withRates);
    // Every snapshot has its reading except the newest one, which waits for the next run.
    const newest = withRates.reduce((a, b) => (a.spec.daysAgo < b.spec.daysAgo ? a : b));
    for (const s of withRates) {
      if (s === newest) continue;
      const lines = fakeReading({
        age: s.age,
        rates: s.rates,
        accountMedians: medians.get(`${s.accountId}:${s.age}`) ?? s.rates,
        technique: hookLabel(s.spec.technique),
      });
      seed.postReadings.push({
        post_id: s.postId,
        age: s.age,
        observed: lines.observed,
        hypotheses: lines.hypotheses,
        created_at: new Date(
          now.getTime() - s.spec.daysAgo * DAY_MS + AGE_MS[s.age] + HOUR_MS,
        ).toISOString(),
      });
    }
    seed.insightsRuns.push({
      kind: "fake",
      due: 1,
      message: "The fake runner wrote readings.",
      created_at: new Date(now.getTime() - 3 * HOUR_MS).toISOString(),
    });
  }
  return seed;
}

/** The post's id in a scenario. */
export function insightsPostId(scenario: string, key: string): string {
  return baseSeed(scenario, new Date(0)).id("post", key);
}

/**
 * Insights (ADR 0012): eight Factory videos on two accounts posted 1 to 30 days ago, frozen at
 * every age they reached (24 h, 72 h, 7 d, 28 d), with hook techniques, structures, styles and a
 * routine, and a reading for every snapshot but the newest. One video has no watch time and skip
 * rate (n/a) and one no length.
 */
export const insights: Scenario = {
  name: "insights",
  page: "/insights",
  description:
    "Insights tab: eight videos with snapshots at 24 h, 72 h, 7 d and 28 d, rates (some n/a), medians by technique, structure, style and routine, and readings.",
  build: ({ now }) => build("insights", now, { readings: true, fresh: false }),
};

/**
 * The same videos with no readings yet, plus one posted 25 hours ago that the next video sync
 * snapshots at 24 h. "Write readings now" runs the fake readings session.
 */
export const insightsDue: Scenario = {
  name: "insights-due",
  page: "/insights",
  description:
    "Insights tab with snapshots waiting for readings (Write readings now runs the fake session) and a post just past 24 h for the next sync to snapshot.",
  build: ({ now }) => build("insights-due", now, { readings: false, fresh: true }),
};

export const INSIGHTS_SCENARIOS: readonly Scenario[] = [insights, insightsDue];
