import { describe, expect, it } from "vitest";
import { BRAND_OVER_STYLE, briefBrand, defaultVoice, recipeBrand, type BrandSource } from "./brand";

const BRAND: BrandSource = {
  id: "b-1",
  name: "How It Works",
  promise: "One mechanism, explained in a minute",
  kit: { typefaces: { headline: "Space Grotesk", body: "Inter" }, never: ["No pie charts"] },
  kitVersion: 3,
  voiceKey: "design-m2",
};

describe("briefBrand", () => {
  it("sends the kit, its version, the colour jobs, the voice and the brand-over-style rule", () => {
    const b = briefBrand(BRAND);
    expect(b).toMatchObject({
      id: "b-1",
      name: "How It Works",
      promise: "One mechanism, explained in a minute",
      kit: BRAND.kit,
      kit_version: 3,
      voice: "design-m2",
      rule: BRAND_OVER_STYLE,
    });
    expect(b?.color_roles.signal).toBe("The one thing to notice right now");
  });

  it("is null without a brand or with an empty kit", () => {
    expect(briefBrand(null)).toBeNull();
    expect(briefBrand({ ...BRAND, kit: {} })).toBeNull();
  });
});

describe("defaultVoice", () => {
  it("keeps a chosen voice and falls back to the brand's", () => {
    expect(defaultVoice("other", BRAND)).toBe("other");
    expect(defaultVoice(null, BRAND)).toBe("design-m2");
    expect(defaultVoice(undefined, BRAND)).toBe("design-m2");
    expect(defaultVoice(null, null)).toBeNull();
    expect(defaultVoice(null, { ...BRAND, voiceKey: null })).toBeNull();
  });
});

describe("recipeBrand", () => {
  it("keeps the kit as it was at delivery", () => {
    const kit = { never: ["No pie charts"] };
    const snap = recipeBrand({ ...BRAND, kit });
    kit.never.push("No flashing");
    expect(snap).toEqual({ id: "b-1", kit_version: 3, kit: { never: ["No pie charts"] } });
  });

  it("is null for a brand without a kit", () => {
    expect(recipeBrand({ ...BRAND, kit: {} })).toBeNull();
    expect(recipeBrand(null)).toBeNull();
  });
});
