import { describe, expect, it } from "vitest";
import { fakeOptions } from "@/lib/brands/fake-setup";
import { brandKitIssues, brandReadiness, type BrandKit } from "./brand-kit";
import {
  SETUP_STEPS,
  activeStep,
  isBrandFile,
  nextStep,
  optionFiles,
  optionPatch,
  parseOptions,
} from "./brand-setup";

const BRAND = "11111111-2222-4333-8444-555555555555";
const CTX = { brandId: BRAND, voiceKeys: ["design-m2", "design-f1", "design-m3"] };

const PALETTE = {
  ink: "#0e1726",
  paper: "#ffffff",
  muted: "#9aa4b2",
  signal: "#ffb020",
  second: "#2ec4b6",
  problem: "#ff5a5f",
};

describe("parseOptions", () => {
  it("needs 2 to 5 options", () => {
    const one = parseOptions("voice", [{ voice_key: "design-m2" }], CTX);
    expect(one.ok).toBe(false);
    if (!one.ok) expect(one.issues[0]?.field).toBe("options");
    const six = parseOptions("voice", Array(6).fill({ voice_key: "design-m2" }), CTX);
    expect(six.ok).toBe(false);
    expect(parseOptions("voice", "nope", CTX).ok).toBe(false);
  });

  it("lists every issue of a failing palette, per option and field", () => {
    const res = parseOptions(
      "palette",
      [
        { palette: PALETTE },
        { palette: { ...PALETTE, signal: "#1a2230", problem: undefined } },
        { palette: { ...PALETTE, muted: "red" } },
      ],
      CTX,
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    const fields = res.issues.map((i) => i.field);
    expect(fields).toContain("options.1.palette.signal");
    expect(fields).toContain("options.1.palette.problem");
    expect(fields).toContain("options.2.palette.muted");
    expect(fields.some((f) => f.startsWith("options.0"))).toBe(false);
    expect(res.issues.find((i) => i.field === "options.1.palette.signal")?.message).toMatch(
      /on ink; it needs at least 4.5:1/,
    );
  });

  it("keeps names, promises and the why, and refuses empty ones", () => {
    const res = parseOptions(
      "name",
      [
        { name: "  Tiny   Engines ", promise: "How small machines work", why: "Short" },
        { name: "", promise: "" },
      ],
      CTX,
    );
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.issues.map((i) => i.field)).toEqual(["options.1.name", "options.1.promise"]);
    const ok = parseOptions(
      "name",
      [
        { name: "  Tiny   Engines ", promise: "How small machines work", why: "Short" },
        { name: "Gears", promise: "One gear at a time" },
      ],
      CTX,
    );
    expect(ok).toEqual({
      ok: true,
      options: [
        { name: "Tiny Engines", promise: "How small machines work", why: "Short" },
        { name: "Gears", promise: "One gear at a time" },
      ],
    });
  });

  it("only takes voices from the library and files under the brand's folder", () => {
    const voices = parseOptions("voice", [{ voice_key: "design-m2" }, { voice_key: "x" }], CTX);
    expect(voices.ok).toBe(false);
    const logos = parseOptions(
      "logo",
      [
        { logo: `brands/${BRAND}/setup/a.svg` },
        { logo: "brands/other/setup/b.svg" },
        { logo: `brands/${BRAND}/../x.svg` },
      ],
      CTX,
    );
    expect(logos.ok).toBe(false);
    if (!logos.ok)
      expect(logos.issues.map((i) => i.field)).toEqual(["options.1.logo", "options.2.logo"]);
  });

  it("checks typefaces against the open-licence list and rules for completeness", () => {
    const type = parseOptions(
      "type",
      [{ typefaces: { headline: "Inter", body: "Inter" } }, { typefaces: { headline: "Arial" } }],
      CTX,
    );
    expect(type.ok).toBe(false);
    if (!type.ok)
      expect(type.issues.map((i) => i.field)).toEqual([
        "options.1.typefaces.body",
        "options.1.typefaces.headline",
      ]);
    const rules = parseOptions("rules", [{ signature: "x" }, { never: [] }], CTX);
    expect(rules.ok).toBe(false);
    if (!rules.ok) expect(rules.issues.length).toBeGreaterThan(10);
  });

  it("checks profile copy against each platform's limits", () => {
    const res = parseOptions(
      "profiles",
      [
        {
          profiles: {
            tiktok: { handles: ["has space"], name: "T", bio: "b".repeat(81) },
          },
        },
        { profiles: {} },
      ],
      CTX,
    );
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.issues.map((i) => i.field)).toEqual([
        "options.0.profiles.tiktok.handles.0",
        "options.0.profiles.tiktok.bio",
        "options.1.profiles",
      ]);
  });
});

describe("optionPatch", () => {
  it("says what a pick writes into the brand", () => {
    expect(optionPatch({ name: "A", promise: "B" })).toEqual({ name: "A", promise: "B" });
    expect(optionPatch({ voice_key: "design-m2" })).toEqual({ voiceKey: "design-m2" });
    expect(optionPatch({ logo: `brands/${BRAND}/l.svg` })).toEqual({
      logoPath: `brands/${BRAND}/l.svg`,
    });
    expect(optionPatch({ palette: PALETTE })).toEqual({ kitParts: { palette: PALETTE } });
  });

  it("lists the files an option points at", () => {
    expect(optionFiles({ logo: "brands/x/a.svg", preview: "brands/x/a.png" })).toEqual([
      "brands/x/a.png",
      "brands/x/a.svg",
    ]);
  });
});

describe("steps", () => {
  it("runs the steps in order", () => {
    expect(nextStep([])).toBe("name");
    expect(
      nextStep([
        { step: "name", status: "approved" },
        { step: "palette", status: "waiting" },
      ]),
    ).toBe("palette");
    expect(nextStep(SETUP_STEPS.map((step) => ({ step, status: "approved" as const })))).toBe(null);
    expect(activeStep([{ step: "type", status: "running" }])?.step).toBe("type");
    expect(activeStep([{ step: "type", status: "approved" }])).toBe(null);
  });

  it("isBrandFile keeps files inside the brand's folder", () => {
    expect(isBrandFile(`brands/${BRAND}/setup/a.png`, BRAND)).toBe(true);
    expect(isBrandFile(`brands/${BRAND}/setup/a.jpg`, BRAND)).toBe(false);
    expect(isBrandFile(`brands/${BRAND}//a.png`, BRAND)).toBe(false);
  });
});

describe("the fake set-up runner", () => {
  it("posts options that pass the checks, and picking them all gives a ready brand", () => {
    let kit: BrandKit = {};
    let name = "Tiny Engines";
    let promise = "";
    let voiceKey: string | null = null;
    let hasLogo = false;
    for (const step of SETUP_STEPS) {
      for (const attempt of [1, 2, 3]) {
        const fake = fakeOptions(step, {
          brandId: BRAND,
          name,
          idea: "Small machines, explained. Every day.",
          kit,
          voiceKeys: CTX.voiceKeys,
          attempt,
        });
        const res = parseOptions(step, fake.options, CTX);
        expect(res.ok, `${step} attempt ${attempt}: ${JSON.stringify(res)}`).toBe(true);
        for (const f of fake.files) expect(isBrandFile(f.path, BRAND)).toBe(true);
      }
      const res = parseOptions(
        step,
        fakeOptions(step, {
          brandId: BRAND,
          name,
          idea: "Small machines, explained.",
          kit,
          voiceKeys: CTX.voiceKeys,
          attempt: 1,
        }).options,
        CTX,
      );
      const first = res.ok ? res.options[0] : undefined;
      if (!first) return;
      const patch = optionPatch(first);
      if (patch.name) name = patch.name;
      if (patch.promise) promise = patch.promise;
      if (patch.voiceKey) voiceKey = patch.voiceKey;
      if (patch.logoPath) hasLogo = true;
      if (patch.kitParts) kit = { ...kit, ...patch.kitParts };
    }
    expect(brandKitIssues(kit)).toEqual([]);
    expect(brandReadiness({ name, promise, kit, voiceKey, hasLogo }).ready).toBe(true);
  });
});
