import type { Json } from "@/lib/db/types";
import { FAKE_INTENTS } from "@/lib/domain/factory/events";
import { fakeReport } from "@/lib/domain/factory/fake-outputs";
import { visualScoreDisagreement, parseVisualScore } from "@/lib/domain/factory/reports";
import { stableUuid } from "@/lib/hash";
import { HOUR_MS, addMaya, addProduction, baseSeed, mayaProfile } from "./factory";
import type { SandboxSeed, Scenario } from "./types";

/**
 * The ready-to-post and plan checks from the video-editor rule audit (BC-61). Matthew's avatar
 * account @maya.explains is tagged Commercial and isn't disclosed as AI yet; its tides video uses a
 * CC BY-NC image, a hashtag repeats a caption word, and the session called a failing visual score
 * "passed". A second avatar account, @leo.builds, shows that one render can't go to two personas.
 */

const json = (v: unknown) => v as NonNullable<Json>;
const KEY = "tides";
const NC_CREDIT = "Moon imagery: Lunar Atlas by J. Rivera, CC BY-NC 4.0";

/** The video page of a compliance scenario. */
export function compliancePage(name: string): string {
  return `/factory/${stableUuid(name, "production", KEY)}`;
}

export function complianceSeed(name: string, now: Date): SandboxSeed {
  const { seed, id } = baseSeed(name, now);
  const at = (h: number) => new Date(now.getTime() - h * HOUR_MS).toISOString();
  const maya = seed.accounts.find((a) => a.id === id("account", "maya"));
  if (maya) maya.tags = ["AI avatar", "Commercial"];
  const avatarId = addMaya(seed, id, now);
  const pid = addProduction(seed, id, now, {
    key: KEY,
    idea: "How the moon causes tides",
    style: "realistic-3d",
    account: "maya",
    avatar: avatarId,
    done: ["idea", "script", "style", "visuals", "face_quote", "render"],
    status: "ready",
    hoursAgo: 6,
  });
  const p = seed.factory.productions.find((x) => x.id === pid);
  if (p) p.caption = `${p.caption ?? ""}\n${NC_CREDIT}`;
  const render = seed.factory.steps.find((s) => s.production_id === pid && s.step === "render");
  if (render) {
    render.output = json({
      ...(render.output as Record<string, unknown>),
      imagery_credits: [NC_CREDIT],
    });
  }

  // The session said "passed"; its scores have a 0 for contrast (12 of 14): kept as failed.
  const report = fakeReport(0);
  const visual = {
    scores: { ...report.visual_score.scores, contrast: 0, safe_area: 2, frame0: 2 },
    notes: ["The moon label is grey on grey."],
    passed: true,
  };
  const parsed = parseVisualScore(visual);
  const versionId = id("version", "1");
  seed.factory.versions.push({
    id: versionId,
    production_id: pid,
    number: 1,
    media_id: id("media", KEY),
    proxy_path: "/factory/fake/version-1.mp4",
    duration_s: 60,
    fps: 30,
    width: 1080,
    height: 1920,
    bytes: 12_000_000,
    git_sha: "e91f2a7",
    made_by: "render",
    intent: FAKE_INTENTS.render,
    loudness_lufs: -14,
    true_peak_db: -1.5,
    qa: json(report.qa),
    visual_score: json(
      parsed && {
        scores: parsed.scores,
        total: parsed.total,
        max: parsed.max,
        passed: parsed.passed,
        claimed_passed: parsed.claimedPassed,
        notes: parsed.notes,
      },
    ),
    stills: json(report.stills),
    contact_sheet_path: report.contact_sheet,
    created_at: at(5),
  });
  seed.factory.events.push(
    {
      production_id: pid,
      actor: "session",
      step: "render",
      intent: FAKE_INTENTS.render,
      created_at: at(5),
    },
    {
      production_id: pid,
      actor: "system",
      step: "render",
      intent: visualScoreDisagreement(parsed) ?? "",
      created_at: at(4.99),
    },
  );
  seed.factory.packs.push({
    production_id: pid,
    version_id: versionId,
    caption: p?.caption ?? "",
    // #moon repeats a word of the caption ("How the moon causes tides").
    hashtags: ["moon", "oceanscience"],
  });
  return seed;
}

export const factoryReadyCompliance: Scenario = {
  name: "factory-ready-compliance",
  page: compliancePage("factory-ready-compliance"),
  description:
    "An avatar video on @maya.explains (tagged Commercial, AI disclosure not ticked) with a CC BY-NC image and #moon in a caption about the moon: three checks fail. Its visual score said passed with a 0.",
  build: ({ now }) => complianceSeed("factory-ready-compliance", now),
};

/**
 * Two avatar accounts (@maya.explains and @leo.builds) and @codingjourney without one: Add content
 * refuses one video on both avatars and allows it on one avatar plus @codingjourney.
 */
export function personasSeed(name: string, now: Date): SandboxSeed {
  const { seed, id } = baseSeed(name, now, [
    {
      key: "cj",
      handle: "codingjourney",
      brand: "Coding Journey",
      slots: ["09:00", "13:00", "19:00"],
    },
    {
      key: "maya",
      handle: "maya.explains",
      brand: "Maya explains",
      slots: ["12:00", "18:30"],
      aiDone: true,
    },
    { key: "leo", handle: "leo.builds", brand: "Leo builds", slots: ["10:00"], aiDone: true },
  ]);
  addMaya(seed, id, now);
  seed.factory.avatars.push({
    id: id("avatar", "leo"),
    account_id: id("account", "leo"),
    name: "Leo",
    studio_step: "done",
    current_version: 1,
    profile: mayaProfile(1),
    studio: {},
  });
  return seed;
}

export const addContentPersonas: Scenario = {
  name: "add-content-personas",
  page: "/workflow",
  description:
    "Two avatar accounts (@maya.explains, @leo.builds) and @codingjourney: Add content refuses one video on both avatars.",
  build: ({ now }) => personasSeed("add-content-personas", now),
};

export const COMPLIANCE_SCENARIOS: readonly Scenario[] = [
  factoryReadyCompliance,
  addContentPersonas,
];
