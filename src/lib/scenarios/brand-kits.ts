import { stableUuid } from "@/lib/hash";
import { emptySeed, type Scenario } from "./types";

/**
 * Brand pages (ADR 0011, BC-48). Brand colours here are data, not UI styling (the literal-colour
 * scan allows `src/lib/scenarios/brand-*.ts`).
 */

const NAME = "brand-kits";
export const BRAND_IDS = {
  empty: stableUuid(NAME, "brand", "empty"),
  ready: stableUuid(NAME, "brand", "ready"),
};

export const READY_KIT = {
  palette: {
    ink: "#0e1726",
    paper: "#ffffff",
    muted: "#9aa4b2",
    signal: "#ffb020",
    second: "#2ec4b6",
    problem: "#ff5a5f",
  },
  typefaces: { headline: "Space Grotesk", body: "Inter" },
  treatments: {
    titles: "Space Grotesk 700, one claim per scene, at the safe top",
    backgrounds: "Flat ink, or a photo under an ink scrim (90% top, 50% middle, 95% bottom)",
    icons: "Rounded line icons in paper; the one to notice in signal",
    graphs: "Bars on a zero baseline, labelled directly, no legends",
    animation: "Every move is a step of the mechanism and lands on its word",
    transitions: "One brand wipe led by signal, 15 frames, whoosh 4 frames early",
    audio: "Calm music bed under the voice; one whoosh per scene change",
  },
  signature: "Every video ends on the signal dot closing the loop it opened",
  never: ["No pie charts", "No flashing more than three times a second", "No stock footage"],
};

export const brandEmpty: Scenario = {
  name: "brand-empty",
  description: "A new brand with nothing set yet: every part of its kit is still to do.",
  page: `/accounts/brands/${BRAND_IDS.empty}`,
  build() {
    const seed = emptySeed("Europe/London");
    seed.brands.push({ id: BRAND_IDS.empty, name: "Tiny Engines" });
    return seed;
  },
};

export const brandKitReady: Scenario = {
  name: "brand-kit-ready",
  description:
    "A brand with its idea, promise, palette, typefaces, voice and video rules filled in.",
  page: `/accounts/brands/${BRAND_IDS.ready}`,
  build() {
    const seed = emptySeed("Europe/London");
    seed.brands.push({
      id: BRAND_IDS.ready,
      name: "How It Works",
      idea: "Short explainers that animate the real mechanism behind everyday things.",
      promise: "One mechanism, explained in a minute",
      kit: READY_KIT,
      kit_version: 3,
      voice_key: "design-m2",
    });
    return seed;
  },
};

export const BRAND_SCENARIOS: readonly Scenario[] = [brandEmpty, brandKitReady];
