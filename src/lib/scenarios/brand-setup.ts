import { fakeOptions } from "@/lib/brands/fake-setup";
import type { Json } from "@/lib/db/types";
import { SETUP_STEPS } from "@/lib/domain/brand-setup";
import { stableUuid } from "@/lib/hash";
import { emptySeed, type Scenario } from "./types";

/**
 * The guided brand set-up (ADR 0011, BC-50). In the Sandbox the fake runner answers every step at
 * once, so both scenarios can be clicked through to a ready brand.
 */

const NAME = "brand-setup";
export const SETUP_BRAND_ID = stableUuid(NAME, "brand");
const IDEA = "Short explainers that animate the small machines inside everyday things.";

export const brandSetupStart: Scenario = {
  name: "brand-setup-start",
  description: "A new brand with its idea written and the guided set-up not started yet.",
  page: `/accounts/brands/${SETUP_BRAND_ID}`,
  build() {
    const seed = emptySeed("Europe/London");
    seed.brands.push({ id: SETUP_BRAND_ID, name: "Tiny Engines", idea: IDEA });
    return seed;
  },
};

export const brandSetupPalette: Scenario = {
  name: "brand-setup-palette",
  description: "The set-up mid-way: the name is picked and the palette options are waiting.",
  page: `/accounts/brands/${SETUP_BRAND_ID}`,
  build() {
    const seed = emptySeed("Europe/London");
    const name = "Tiny Engines";
    const promise = "How the small machines around you work, in a minute";
    seed.brands.push({ id: SETUP_BRAND_ID, name, idea: IDEA, promise });
    const palette = fakeOptions("palette", {
      brandId: SETUP_BRAND_ID,
      name,
      idea: IDEA,
      kit: {},
      voiceKeys: [],
      attempt: 1,
    });
    for (const step of SETUP_STEPS) {
      seed.brandSetupSteps.push({
        brand_id: SETUP_BRAND_ID,
        step,
        ...(step === "name"
          ? { status: "approved", attempt: 1, picked: { name, promise } }
          : step === "palette"
            ? { status: "waiting", attempt: 1, options: palette.options as NonNullable<Json> }
            : { status: "pending" }),
      });
    }
    return seed;
  },
};

export const BRAND_SETUP_SCENARIOS: readonly Scenario[] = [brandSetupStart, brandSetupPalette];
