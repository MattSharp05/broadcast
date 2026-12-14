import type { BrandKit } from "@/lib/domain/brand-kit";
import type { SetupStep } from "@/lib/domain/brand-setup";

/**
 * The Sandbox's fake set-up runner (ADR 0011): canned options for each step, posted at once so
 * scenarios, e2e and production QA need no session. Everything here passes the same checks as a
 * session's options. Brand colours here are data, not UI styling (the literal-colour scan allows
 * this file).
 */

export interface FakeInput {
  brandId: string;
  name: string;
  idea: string;
  kit: BrandKit;
  /** Voices a session may offer, in library order. */
  voiceKeys: readonly string[];
  attempt: number;
}

/** A logo the fake runner draws and uploads before posting its options. */
export interface FakeFile {
  path: string;
  body: string;
  contentType: "image/svg+xml";
}

export interface FakeOptions {
  options: Record<string, unknown>[];
  files: FakeFile[];
}

const PALETTES = [
  {
    why: "Night ink with an amber signal: calm, readable, one thing to notice.",
    palette: {
      ink: "#0e1726",
      paper: "#ffffff",
      muted: "#9aa4b2",
      signal: "#ffb020",
      second: "#2ec4b6",
      problem: "#ff5a5f",
    },
  },
  {
    why: "Warm paper background with a deep red signal, like a printed explainer.",
    palette: {
      ink: "#fbf7ef",
      paper: "#1d2433",
      muted: "#5b6472",
      signal: "#a8321a",
      second: "#2c6e8f",
      problem: "#8f2d56",
    },
  },
  {
    why: "Deep teal ink with a lime signal: technical and bright.",
    palette: {
      ink: "#0b2b2e",
      paper: "#f2f7f5",
      muted: "#9bb5b0",
      signal: "#c6f45a",
      second: "#7cc4ff",
      problem: "#ff7a6b",
    },
  },
];

const DEFAULT_PALETTE = {
  ink: "#0e1726",
  paper: "#ffffff",
  signal: "#ffb020",
};

const TYPE_PAIRS = [
  { headline: "Space Grotesk", body: "Inter", why: "Engineered and plain; numbers read well." },
  { headline: "Fraunces", body: "Inter Tight", why: "A warm serif title over a tight sans." },
  { headline: "Sora", body: "DM Sans", why: "Round and friendly, still clear at caption size." },
];

const RULES = [
  {
    why: "Mechanism first: every move explains a step.",
    treatments: {
      titles: "Headline face, one claim per scene, at the safe top",
      backgrounds: "Flat ink; a photo only under an ink scrim",
      icons: "Rounded line icons in paper; the one to notice in signal",
      graphs: "Bars on a zero baseline, labelled directly, no legends",
      animation: "Every move is a step of the mechanism and lands on its word",
      transitions: "One brand wipe led by signal, 15 frames",
      audio: "Calm music bed under the voice; one whoosh per scene change",
    },
    signature: "Every video ends on the signal dot closing the loop it opened",
    never: ["No pie charts", "No flashing more than three times a second", "No stock footage"],
  },
  {
    why: "Paper diagrams: drawn, labelled, slow enough to read.",
    treatments: {
      titles: "Headline face in paper, left-aligned, at most six words",
      backgrounds: "Flat ink with a faint muted grid",
      icons: "Hand-drawn outline icons; filled only when they matter",
      graphs: "Lines over bars when time matters; label the last point",
      animation: "Draw on, then hold for a beat before the next idea",
      transitions: "Cut on the word; a slide only between chapters",
      audio: "Pencil and paper foley; music only in the intro and outro",
    },
    signature: "Each video opens on a blank page that the first sentence draws",
    never: ["No 3D charts", "No more than two typefaces", "No text under 40 px"],
  },
];

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((w) => w.charAt(0)) : [name.slice(0, 2)];
  return letters.join("").toUpperCase() || "B";
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 20) || "brand"
  );
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** A simple logo drawn in code (ADR 0011, option A): a mark with the brand's initials. */
export function logoSvg(name: string, kit: BrandKit, shape: "circle" | "square"): string {
  const p = { ...DEFAULT_PALETTE, ...kit.palette };
  const mark =
    shape === "circle"
      ? `<circle cx="256" cy="256" r="232" fill="${p.ink}"/><circle cx="388" cy="132" r="36" fill="${p.signal}"/>`
      : `<rect x="24" y="24" width="464" height="464" rx="96" fill="${p.ink}"/><rect x="96" y="372" width="320" height="24" rx="12" fill="${p.signal}"/>`;
  const font = kit.typefaces?.headline ?? "Space Grotesk";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`,
    mark,
    `<text x="256" y="256" dy="0.35em" text-anchor="middle" font-family="${escapeXml(font)}, sans-serif" font-weight="700" font-size="200" fill="${p.paper}">${escapeXml(initials(name))}</text>`,
    `</svg>`,
  ].join("");
}

function promiseFrom(idea: string): string {
  const first = idea.split(/(?<=[.!?])\s/)[0]?.trim() ?? "";
  return (first || "One idea, explained in a minute").slice(0, 200);
}

/** The canned options for `step` (rotated by attempt, so a redo shows something different). */
export function fakeOptions(step: SetupStep, input: FakeInput): FakeOptions {
  const rot = <T>(list: readonly T[], n: number): T[] =>
    Array.from({ length: n }, (_, i) => list[(i + input.attempt - 1) % list.length]).filter(
      (x): x is T => x !== undefined,
    );
  const name = input.name.trim() || "New brand";
  switch (step) {
    case "name":
      return {
        files: [],
        options: [
          { name, promise: promiseFrom(input.idea), why: "Keeps the name you started with." },
          {
            name: `${name} Explained`.slice(0, 60),
            promise: "One mechanism, explained in a minute",
            why: "Says what the videos do.",
          },
        ],
      };
    case "palette":
      return { files: [], options: rot(PALETTES, 2).map((p) => ({ ...p })) };
    case "type":
      return {
        files: [],
        options: rot(TYPE_PAIRS, 3).map(({ why, headline, body }) => ({
          why,
          typefaces: { headline, body },
        })),
      };
    case "logo": {
      const path = (shape: string) =>
        `brands/${input.brandId}/setup/logo-${input.attempt}-${shape}.svg`;
      return {
        files: (["circle", "square"] as const).map((shape) => ({
          path: path(shape),
          body: logoSvg(name, input.kit, shape),
          contentType: "image/svg+xml" as const,
        })),
        options: [
          { logo: path("circle"), why: "A round mark with the signal dot: reads at 110 px." },
          { logo: path("square"), why: "A rounded square with an underline in the signal." },
        ],
      };
    }
    case "voice":
      return {
        files: [],
        options: input.voiceKeys.slice(0, 3).map((voice_key) => ({
          voice_key,
          why: "Clear and even; fits short explainers.",
        })),
      };
    case "rules":
      return { files: [], options: rot(RULES, 2).map((r) => ({ ...r })) };
    case "profiles": {
      const handle = slug(name);
      const bio = promiseFrom(input.idea);
      const copy = (h: string) => ({
        instagram: {
          handles: [h, `${h}.videos`],
          name: name.slice(0, 30),
          bio: bio.slice(0, 150),
          first_posts: "Post three explainers in the first week; pin the best one.",
        },
        tiktok: {
          handles: [h, `${h}_`],
          name: name.slice(0, 30),
          bio: bio.slice(0, 80),
          first_posts: "Post daily for two weeks; reply to comments with a video.",
        },
        youtube: {
          handles: [h, `${h}-shorts`],
          name,
          bio,
          link: "New explainer every day",
          first_posts: "Upload the same Shorts; add a playlist per topic.",
        },
      });
      return {
        files: [],
        options: [
          { profiles: copy(handle), why: "The name as the handle everywhere." },
          { profiles: copy(`the${handle}`.slice(0, 24)), why: "A fallback if the name is taken." },
        ],
      };
    }
  }
}
