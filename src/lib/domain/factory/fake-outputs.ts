import { estimateFaceClips, type Estimate, type SlotPlan } from "./budget";
import type { ContentFormat } from "@/lib/domain/carousel";
import type { ScriptLine } from "./rework";
import type { FactoryStep } from "./steps";
import { STYLE_PACKS, stylePack } from "./styles";

/**
 * Canned checkpoint outputs for the fake runner (Sandbox, scenarios, e2e): what a Claude session
 * would post for each step, deterministic, with no session and no money. The shapes are the
 * factory API's (docs/factory-api.md).
 */

export interface IdeaOutput {
  title: string;
  brief: string;
  audience: string;
  hook: string;
}
export interface ScriptOutput {
  version: number;
  hook: string;
  /** The chosen hook pair (video-editor hook-types.json): verbal technique and frame-0 approach. */
  hook_technique?: string;
  visual_hook?: string;
  /** The id of the line that pays the hook off. */
  promise?: string;
  /** The script structure (video-editor structures.json). */
  structure?: string;
  lines: ScriptLine[];
}
export interface FramesOutput {
  /** One frame, or the same beat in 2–3 styles when comparing (`style`, one `recommended`). */
  frames: { url: string; caption: string; style?: string; recommended?: boolean }[];
}
export interface StillsOutput {
  stills: { url: string; scene: string; caption: string }[];
  /** The storyboard (BC-40): optional; without it Broadcast estimates cards from the stills. */
  cards?: { scene: string; text: string; seconds: number; still: string }[];
}
export interface QuoteOutput {
  model: string;
  slots: SlotPlan[];
  quote: Estimate;
}
export interface RenderOutput {
  /** Absent for a carousel, which has `slides` instead. */
  duration_s?: number;
  slides?: { url: string; alt: string }[];
  face_share: number | null;
  imagery_credits: string[];
  /** The version report (playbook Ch 2, 6, 9): checks, visual rubric, stills, revisions. */
  qa?: FakeQaRecord[];
  visual_score?: {
    scores: Record<string, number>;
    total: number;
    passed: boolean;
    notes: string[];
  };
  stills?: { url: string; t_s: number; caption: string }[];
  contact_sheet?: string;
  revisions?: {
    voice_takes: number;
    renders: number;
    sessions: number;
    fix_passes: number;
    minutes: number;
    notes: { stage: string; reason: string }[];
  };
  /** Set by the server once the upload is stored. */
  media_id?: string;
}

export type StepOutput =
  IdeaOutput | ScriptOutput | FramesOutput | StillsOutput | QuoteOutput | RenderOutput;

export interface FakeContext {
  /** Absent: a video. */
  format?: ContentFormat;
  idea: string;
  style: string | null;
  /** Comparing styles: the ticked candidates (empty: the runner picks). Null: one style. */
  compare?: readonly string[] | null;
  useAvatar: boolean;
  faceModel: string;
  /** Script version so far (a script rework bumps it). */
  scriptVersion: number;
  /** Visuals rework count, so redone stills differ. */
  attempt: number;
}

export const FAKE_SLOTS: readonly SlotPlan[] = [
  { slot: "hook", seconds: 5 },
  { slot: "mid", seconds: 6 },
  { slot: "cta", seconds: 4 },
];
export const FAKE_DURATION_S = 60;
/** What each sample slide of a fake carousel shows. */
export const FAKE_SLIDE_ALTS = [
  "The claim, in large type",
  "The cause, as a labelled diagram",
  "The build-up, step by step",
  "The payoff",
  "What to remember",
] as const;

function topic(idea: string): string {
  const t = idea
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "");
  return t || "How tides work";
}

function frame(style: string | null, n: number): string {
  const pack = stylePack(style);
  return n === 1 && pack?.example ? pack.example : `/factory/fake/still-${((n - 1) % 4) + 1}.svg`;
}

export function fakeOutput(step: FactoryStep, ctx: FakeContext): StepOutput {
  const t = topic(ctx.idea);
  switch (step) {
    case "idea":
      return {
        title: t.length > 60 ? `${t.slice(0, 57)}...` : t,
        brief: `A 60-second explainer: ${t}. One clear idea, a surprising fact up front, no call to action.`,
        audience: "Curious adults scrolling Reels; no background knowledge.",
        hook: `You've been wrong about this your whole life.`,
      };
    case "script": {
      const v = ctx.scriptVersion + 1;
      const lines: ScriptLine[] = [
        {
          id: "l1",
          text: "You've been wrong about this your whole life.",
          slot: ctx.useAvatar ? "hook" : null,
        },
        { id: "l2", text: `Here's what really happens: ${t.toLowerCase()}.` },
        {
          id: "l3",
          text: "It starts with something you can't see.",
          slot: ctx.useAvatar ? "mid" : null,
        },
        { id: "l4", text: "Then it builds, slowly, every single day." },
        {
          id: "l5",
          text: v > 1 ? `Version ${v}: and now you know.` : "And now you know.",
          slot: ctx.useAvatar ? "cta" : null,
        },
      ];
      return {
        version: v,
        hook: lines[0]?.text ?? "",
        hook_technique: ctx.useAvatar ? "wrong-way-right-way" : "refutation",
        visual_hook: "subject-alive",
        promise: lines[lines.length - 1]?.id ?? "l1",
        structure: "misconception-correction-demo",
        lines,
      };
    }
    case "style": {
      if (ctx.compare) {
        const picks = (
          ctx.compare.length
            ? [...ctx.compare]
            : STYLE_PACKS.filter((p) => p.example).map((p) => p.key)
        ).slice(0, 3);
        return {
          frames: picks.map((key, i) => ({
            url: frame(key, 1),
            caption: `The hook beat in ${stylePack(key)?.label ?? key}.`,
            style: key,
            ...(i === 0 ? { recommended: true } : {}),
          })),
        };
      }
      return {
        frames: [{ url: frame(ctx.style, 1), caption: "The hook beat in the chosen style." }],
      };
    }
    case "visuals": {
      const stills = [1, 2, 3, 4].map((n) => ({
        url: frame(ctx.style, n + ctx.attempt),
        scene: `s${n}`,
        caption: ["Hook", "The cause", "The build-up", "The payoff"][n - 1] ?? `Scene ${n}`,
      }));
      const board: [string, number][] = [
        ["Cold open: the claim, said straight to camera.", 6],
        [`The setup: ${t.toLowerCase()}, drawn as a simple diagram.`, 14],
        ["The cause, slowed down so each label reads.", 16],
        ["The build-up: one day, then a month, sped up.", 14],
        ["The payoff line, then the end card.", 10],
      ];
      return {
        stills,
        cards: board.map(([text, seconds], i) => ({
          scene: `s${i + 1}`,
          text,
          seconds,
          still: frame(ctx.style, i + 1 + ctx.attempt),
        })),
      };
    }
    case "face_quote":
      return {
        model: ctx.faceModel,
        slots: [...FAKE_SLOTS],
        quote: estimateFaceClips(ctx.faceModel, FAKE_SLOTS),
      };
    case "render": {
      if (ctx.format === "carousel")
        return {
          slides: FAKE_SLIDE_ALTS.map((alt, i) => ({
            url: `/factory/fake/still-${(i % 4) + 1}.svg`,
            alt,
          })),
          face_share: null,
          imagery_credits: [],
          ...fakeReport(ctx.attempt, { carousel: true }),
        };
      const faceS = FAKE_SLOTS.reduce((s, x) => s + x.seconds, 0);
      return {
        duration_s: FAKE_DURATION_S,
        face_share: ctx.useAvatar ? faceS / FAKE_DURATION_S : null,
        imagery_credits: [],
        ...fakeReport(ctx.attempt),
      };
    }
  }
}

export interface FakeQaRecord {
  id: string;
  category: string;
  status: "pass" | "warn" | "fail";
  measured: string;
  threshold: string;
  note?: string;
}

/**
 * What a session's qa.py, visual reviewer and revision count would send with a render, so the
 * Sandbox shows version reports. `attempt` counts earlier renders: the first one carries a warning
 * and one fix pass; later ones pass clean. `fail: true` adds a failing timing check (a skipped
 * routine video).
 */
export function fakeReport(attempt: number, opts: { fail?: boolean; carousel?: boolean } = {}) {
  const first = attempt === 0;
  const qa: FakeQaRecord[] = [
    {
      id: "pacing.wordsPerMinute",
      category: "pacing",
      status: "pass",
      measured: "158 wpm",
      threshold: "≤ 180 wpm",
    },
    {
      id: "pacing.ideaUnits",
      category: "pacing",
      status: "pass",
      measured: "1.4 per line",
      threshold: "≤ 2 per line",
    },
    {
      id: "timing.firstSentence",
      category: "timing",
      status: first ? "warn" : "pass",
      measured: first ? "3.4 s" : "2.6 s",
      threshold: "≤ 3 s",
      ...(first ? { note: "The first sentence ends after 3 s; tighten the hook line." } : {}),
    },
    opts.fail
      ? {
          id: "timing.lastWord",
          category: "timing",
          status: "fail",
          measured: "0.1 s before the end",
          threshold: "≥ 0.5 s",
          note: "The last word is cut by the end of the video.",
        }
      : {
          id: "timing.lastWord",
          category: "timing",
          status: "pass",
          measured: "0.8 s before the end",
          threshold: "≥ 0.5 s",
        },
    {
      id: "sync.captions",
      category: "sync",
      status: "pass",
      measured: "max drift 40 ms",
      threshold: "≤ 120 ms",
    },
    {
      id: "sound.loudness",
      category: "sound",
      status: "pass",
      measured: "−14.1 LUFS",
      threshold: "−16…−12 LUFS",
    },
    {
      id: "sound.truePeak",
      category: "sound",
      status: "pass",
      measured: "−1.6 dBTP",
      threshold: "≤ −1 dBTP",
    },
    {
      id: "script.sentenceLength",
      category: "script",
      status: "pass",
      measured: "max 14 words",
      threshold: "≤ 20 words",
    },
    {
      id: "facts.cited",
      category: "facts",
      status: "pass",
      measured: "3 of 3 numbers cited",
      threshold: "every number",
    },
    {
      id: "visual.safeArea",
      category: "visual",
      status: "pass",
      measured: "0 boxes outside",
      threshold: "0",
    },
  ];
  const scores = {
    frame0: 2,
    safe_area: 2,
    contrast: first ? 1 : 2,
    tokens: 2,
    highlight: 2,
    script: 2,
    facts: first ? 1 : 2,
  };
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  return {
    // A carousel has no timing or sound to measure.
    qa: opts.carousel ? qa.filter((r) => ["script", "facts", "visual"].includes(r.category)) : qa,
    visual_score: {
      scores,
      total,
      passed: total >= 12,
      notes: first
        ? ["The label in scene 3 sits close to the background; raise its contrast."]
        : ["Reads cleanly at phone size."],
    },
    stills: [0, 6, 18, 34, 52].map((t, i) => ({
      url: `/factory/fake/still-${(i % 4) + 1}.svg`,
      t_s: t,
      caption: i === 0 ? "frame 0" : `${t} s`,
    })),
    contact_sheet: "/factory/fake/still-3.svg",
    revisions: {
      voice_takes: first ? 3 : 1,
      renders: first ? 2 : 1,
      sessions: 1,
      fix_passes: first ? 1 : 0,
      minutes: first ? 54 : 18,
      notes: first
        ? [{ stage: "render", reason: "qa timing.lastWord fail: last word 0.1 s before the end" }]
        : [],
    },
  };
}
