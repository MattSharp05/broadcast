import { addDays as addIsoDays, dayRows, type Counts } from "@/lib/domain/tracking";
import { followerDay } from "@/lib/domain/stats-schedule";
import { stableUuid } from "@/lib/hash";
import { FAKE_PERMALINK_BASE, fakeInsights, fakeUserId } from "@/lib/providers/fake";
import { emptySeed, type SandboxSeed, type Scenario } from "./types";

const NAME = "tracking";
const TIMEZONE = "Europe/London";
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Days of history. */
export const TRACKING_DAYS = 90;

const TITLES = [
  "Why the sky is blue",
  "How a git merge works",
  "Rome's best free viewpoints",
  "What is a context window",
  "Paris in 3 days for under €300",
  "How clouds float",
  "My Notion ticket board, explained",
  "Packing lists that fill themselves",
  "What an embedding is",
  "Budget a weekend trip in a minute",
  "Which Tokyo line is fastest?",
  "RAG in 45 seconds",
  "Desk setup tour",
  "How the moon causes tides",
  "Flight delays, handled for you",
  "What a PRD interview looks like",
];

const ACCOUNTS = [
  {
    key: "cj",
    handle: "codingjourney",
    brand: "Coding Journey",
    followers: 1200,
    every: 2,
    tags: ["Coding"],
  },
  { key: "trip", handle: "trip.app", brand: "Trip", followers: 3100, every: 3, tags: ["Trip"] },
  {
    key: "ai",
    handle: "ai.explained",
    brand: "Explainers",
    followers: 5400,
    every: 4,
    tags: ["AI"],
  },
] as const;

/** @codingjourney's videos from the last 30 days: every other one was made by the Factory. */
const FACTORY_DAYS = 30;

/** Every other Factory video (every 4th of @codingjourney's) came from this routine. */
const ROUTINE_ID = stableUuid(NAME, "routine", "explainers");
const ROUTINE_TEMPLATE_ID = stableUuid(NAME, "routine-template", "explainers");

/** A month-long routine on @codingjourney, part way through, with its template's description. */
function explainerRoutine(seed: SandboxSeed, accountId: string, now: Date): void {
  const config = {
    references: [],
    styles: [],
    genreMix: [
      { genre: "explainer", weight: 3 },
      { genre: "brainteaser", weight: 1 },
    ],
    voices: [],
    music: [],
    useAvatar: false,
    avatarId: null,
    rules: "One idea a video, under 45 seconds. Open on the question, answer by second 20.",
  };
  seed.factory.routineTemplates.push({
    id: ROUTINE_TEMPLATE_ID,
    name: "Dev explainers",
    description:
      "Short explainers on how developer tools work (git, context windows, embeddings), with a brainteaser every fourth video to test whether questions hook better than answers.",
    config,
  });
  seed.factory.routines.push({
    id: ROUTINE_ID,
    template_id: ROUTINE_TEMPLATE_ID,
    name: "Dev explainers, 6 weeks",
    status: "running",
    starts_at: new Date(now.getTime() - FACTORY_DAYS * DAY_MS).toISOString(),
    ends_at: new Date(now.getTime() + 12 * DAY_MS).toISOString(),
    posts_per_day: 1,
    window_start: "17:00",
    window_end: "20:00",
    approval: "auto",
    config,
    tags: ["Explainers"],
    planned_at: new Date(now.getTime() - (FACTORY_DAYS + 1) * DAY_MS).toISOString(),
    approved_at: new Date(now.getTime() - (FACTORY_DAYS + 1) * DAY_MS).toISOString(),
  });
  seed.factory.routineAccounts.push({ routine_id: ROUTINE_ID, account_id: accountId });
}

/**
 * A Content Factory video behind a published post, with the tokens its sessions reported (one
 * session per step, Opus with a little Haiku in subagents). Returns the post's id.
 */
function factoryVideo(
  seed: SandboxSeed,
  v: {
    accountId: string;
    n: number;
    caption: string;
    publishedAt: Date;
    mediaId: string;
    permalink: string;
    rng: () => number;
  },
): string {
  const key = String(v.n);
  const postId = stableUuid(NAME, "post", key);
  const mediaAssetId = stableUuid(NAME, "media", key);
  const productionId = stableUuid(NAME, "production", key);
  const iso = v.publishedAt.toISOString();
  seed.media.push({
    id: mediaAssetId,
    storage_path: `sandbox/${NAME}/${key}.mp4`,
    duration_s: 38,
    width: 1080,
    height: 1920,
    bytes: 8_000_000,
  });
  seed.posts.push({
    id: postId,
    account_id: v.accountId,
    media_id: mediaAssetId,
    caption: v.caption,
    timing: "queue",
    scheduled_at: iso,
    status: "published",
    attempts: 1,
    published_at: iso,
    container_id: `fake_container_${NAME}_cj_${key}`,
    media_ig_id: v.mediaId,
    permalink: v.permalink,
  });
  seed.factory.productions.push({
    id: productionId,
    created_at: new Date(v.publishedAt.getTime() - DAY_MS).toISOString(),
    title: v.caption,
    idea: v.caption,
    account_id: v.accountId,
    status: "scheduled",
    caption: v.caption,
    media_id: mediaAssetId,
    post_id: postId,
    routine_id: v.n % 4 === 0 ? ROUTINE_ID : null,
  });
  for (const step of ["idea", "script", "style", "visuals", "render"]) {
    const scale = step === "render" ? 3 : step === "visuals" ? 2 : 1;
    const session = `session_${NAME}_${key}_${step}`;
    const opus = (base: number) => Math.round(base * scale * (0.7 + v.rng() * 0.6));
    seed.factory.usage.push({
      production_id: productionId,
      session_id: session,
      model: "claude-opus-5-5",
      step,
      input_tokens: opus(900),
      output_tokens: opus(6_000),
      cache_read_tokens: opus(420_000),
      cache_write_tokens: opus(38_000),
    });
    if (step === "render") {
      seed.factory.usage.push({
        production_id: productionId,
        session_id: session,
        model: "claude-haiku-5-5",
        step,
        input_tokens: opus(400),
        output_tokens: opus(2_000),
        cache_read_tokens: opus(60_000),
        cache_write_tokens: opus(9_000),
      });
    }
  }
  return postId;
}

/**
 * Tracking (ADR 0010): three accounts with a video every 2–4 days for the last 90 days and a row
 * per video per day, as if the hourly sync had run all along. The numbers follow the fake
 * provider's curve, so a refresh on the page agrees with them. The loader marks the accounts
 * synced "just now" (real time), so the page doesn't refresh on load.
 */
export const tracking: Scenario = {
  name: NAME,
  description:
    "Three accounts with 90 days of daily views on every video; @codingjourney's recent Factory videos have token counts, and half of them came from a running routine. Opens Tracking.",
  page: "/tracking",
  build: ({ now, rng }) => {
    const seed = emptySeed(TIMEZONE);
    const today = followerDay(now, TIMEZONE);
    for (const [ai, a] of ACCOUNTS.entries()) {
      const brandId = stableUuid(NAME, "brand", a.key);
      const accountId = stableUuid(NAME, "account", a.key);
      seed.brands.push({ id: brandId, name: a.brand });
      seed.accounts.push({
        id: accountId,
        brand_id: brandId,
        platform: "fake",
        platform_user_id: fakeUserId(a.handle),
        handle: a.handle,
        profile_url: `${FAKE_PERMALINK_BASE}/${a.handle}`,
        tags: [...a.tags],
        slots: ["09:00", "18:00"],
        status: "ready",
        followers: a.followers,
        created_at: new Date(now.getTime() - (90 - ai) * DAY_MS).toISOString(),
      });
      seed.fakeAccounts.push({ account_id: accountId, failure_mode: null, failures_left: null });
      if (a.key === "cj") explainerRoutine(seed, accountId, now);

      for (let n = 0; n * a.every < TRACKING_DAYS; n += 1) {
        const ageDays = n * a.every + rng() * 0.8;
        const publishedAt = new Date(now.getTime() - ageDays * DAY_MS - 2 * HOUR_MS);
        const mediaId = `fake_media_${NAME}_${a.key}_${n}`;
        const caption = `${TITLES[(n + ai * 5) % TITLES.length]}`;
        const permalink = `${FAKE_PERMALINK_BASE}/${a.handle}/reel/${mediaId}`;
        const videoId = stableUuid(NAME, "video", a.key, String(n));
        seed.fakeContainers.push({
          id: `fake_container_${NAME}_${a.key}_${n}`,
          account_id: accountId,
          video_url: `sandbox://${NAME}/${a.key}/${n}.mp4`,
          caption,
          status_checks: 1,
          media_id: mediaId,
          permalink,
          published_at: publishedAt.toISOString(),
        });
        const latest = fakeInsights(
          mediaId,
          a.followers,
          (now.getTime() - publishedAt.getTime()) / HOUR_MS,
        );
        const made = a.key === "cj" && n % 2 === 0 && ageDays < FACTORY_DAYS;
        const postId = made
          ? factoryVideo(seed, { accountId, n, caption, publishedAt, mediaId, permalink, rng })
          : null;
        seed.platformVideos.push({
          id: videoId,
          account_id: accountId,
          platform: "fake",
          external_id: mediaId,
          caption,
          permalink,
          published_at: publishedAt.toISOString(),
          ...latest,
          stats_at: now.toISOString(),
          post_id: postId,
        });
        // One row per day from the publish day to today: the numbers at the end of each day.
        const first = followerDay(publishedAt, TIMEZONE);
        let previous: { day: string; counts: Counts } | null = null;
        for (let day = first; day <= today; day = addIsoDays(day, 1)) {
          const endOfDay = day === today ? now : new Date(`${addIsoDays(day, 1)}T00:00:00Z`);
          const i = fakeInsights(
            mediaId,
            a.followers,
            (endOfDay.getTime() - publishedAt.getTime()) / HOUR_MS,
          );
          const counts: Counts = {
            views: i.views,
            likes: i.likes,
            comments: i.comments,
            shares: i.shares,
            saves: i.saves,
          };
          for (const r of dayRows({ previous, publishedDay: first, today: day, current: counts })) {
            seed.platformVideoDays.push({
              video_id: videoId,
              day: r.day,
              measured: r.measured,
              taken_at: endOfDay.toISOString(),
              views: r.counts.views,
              likes: r.counts.likes,
              comments: r.counts.comments,
              shares: r.counts.shares,
              saves: r.counts.saves,
              views_gain: r.gains.views,
              likes_gain: r.gains.likes,
              comments_gain: r.gains.comments,
              shares_gain: r.gains.shares,
              saves_gain: r.gains.saves,
            });
          }
          previous = { day, counts };
        }
      }
    }
    return seed;
  },
};
