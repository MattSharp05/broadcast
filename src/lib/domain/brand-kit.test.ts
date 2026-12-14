import { describe, expect, it } from "vitest";
import {
  brandKitIssues,
  brandReadiness,
  contrastRatio,
  formatRatio,
  isEmptyKit,
  parseBrandKit,
  type BrandKit,
  type BrandState,
} from "./brand-kit";

/** The playbook's measured palette (notes-B, Ch 4): every accent passes on ink. */
const PALETTE = {
  ink: "#0e1726",
  paper: "#ffffff",
  muted: "#9aa4b2",
  signal: "#ffb020",
  second: "#2ec4b6",
  problem: "#ff5a5f",
};

const FULL_KIT: BrandKit = {
  palette: PALETTE,
  typefaces: { headline: "Space Grotesk", body: "Inter" },
  treatments: {
    titles: "Space Grotesk 700, one claim per scene",
    backgrounds: "Flat ink, or a photo under an ink scrim",
    icons: "Rounded line icons, paper on ink",
    graphs: "Bars on a zero baseline, labelled directly",
    animation: "Every move is a step of the mechanism, on its word",
    transitions: "One brand wipe led by signal, 15 frames",
    audio: "Whoosh 4 frames before the wipe; music bed low",
  },
  signature: "Every video ends on the signal dot closing the loop",
  never: ["No pie charts", "No flashing more than 3 times a second"],
};

const BRAND: BrandState = {
  name: "How It Works",
  promise: "One mechanism, explained in a minute",
  kit: {
    ...FULL_KIT,
    profiles: {
      instagram: {
        handles: ["howitworks"],
        name: "How It Works",
        bio: "One mechanism, explained in a minute.",
      },
    },
  },
  voiceKey: "design-m2",
  hasLogo: true,
};

describe("contrastRatio", () => {
  it("is 21:1 for white on black and 1:1 for a colour on itself", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("matches the WCAG value for a known pair", () => {
    // #767676 on white is the classic 4.54:1 grey.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("formats rounded down so a near miss doesn't show as a pass", () => {
    expect(formatRatio(4.49)).toBe("4.4:1");
    expect(formatRatio(21)).toBe("21:1");
  });
});

describe("parseBrandKit", () => {
  it("gives an empty kit for anything that isn't an object", () => {
    expect(parseBrandKit(null)).toEqual({});
    expect(parseBrandKit("x")).toEqual({});
    expect(parseBrandKit([1])).toEqual({});
  });

  it("keeps known fields, trims, lower-cases colours and drops the rest", () => {
    const kit = parseBrandKit({
      palette: { ink: " #0E1726 ", glow: "#fff", paper: 3 },
      typefaces: { headline: "Space Grotesk", body: "" },
      treatments: { titles: " Big ", sparkle: "no" },
      signature: "  ",
      never: ["No pies", 4, ""],
      extra: true,
    });
    expect(kit).toEqual({
      palette: { ink: "#0e1726" },
      typefaces: { headline: "Space Grotesk" },
      treatments: { titles: "Big" },
      never: ["No pies"],
    });
  });

  it("round-trips a full kit", () => {
    expect(parseBrandKit(JSON.parse(JSON.stringify(FULL_KIT)))).toEqual(FULL_KIT);
  });
});

describe("brandKitIssues", () => {
  it("accepts an empty kit and the full playbook kit", () => {
    expect(brandKitIssues({})).toEqual([]);
    expect(brandKitIssues(FULL_KIT)).toEqual([]);
  });

  it("refuses a colour that isn't #rrggbb", () => {
    const issues = brandKitIssues({ palette: { signal: "orange" } });
    expect(issues).toEqual([
      { field: "palette.signal", message: "Signal must be a colour like #1a2b3c." },
    ]);
  });

  it("refuses text colours under 4.5:1 and graphics under 3:1 on ink", () => {
    const issues = brandKitIssues({
      palette: { ink: "#0e1726", muted: "#3a4454", problem: "#2a2f3a" },
    });
    expect(issues.map((i) => i.field)).toEqual(["palette.muted", "palette.problem"]);
    expect(issues[0]?.message).toMatch(
      /^Muted has \d+(\.\d)?:1 on ink; it needs at least 4.5:1\.$/,
    );
    expect(issues[1]?.message).toMatch(/needs at least 3:1\.$/);
  });

  it("checks no contrast while ink is missing", () => {
    expect(brandKitIssues({ palette: { muted: "#3a4454" } })).toEqual([]);
  });

  it("refuses the same colour in two roles", () => {
    const issues = brandKitIssues({ palette: { paper: "#ffffff", signal: "#ffffff" } });
    expect(issues).toEqual([
      {
        field: "palette.signal",
        message: "Signal is the same colour as paper; each colour has one job.",
      },
    ]);
  });

  it("refuses a typeface outside the open-licence list", () => {
    const issues = brandKitIssues({ typefaces: { headline: "Helvetica Neue" } });
    expect(issues[0]?.field).toBe("typefaces.headline");
    expect(issues[0]?.message).toContain("Helvetica Neue isn't in the open-licence list");
  });

  it("refuses long treatments, signature and never-list", () => {
    const issues = brandKitIssues({
      treatments: { titles: "x".repeat(401) },
      signature: "y".repeat(301),
      never: [...Array.from({ length: 12 }, (_, i) => `rule ${i}`), "z".repeat(121)],
    });
    expect(issues.map((i) => i.field)).toEqual([
      "treatments.titles",
      "signature",
      "never",
      "never.12",
    ]);
    expect(issues[2]?.message).toBe("The never-list has 13 items; keep it to 12.");
  });
});

describe("brandReadiness", () => {
  it("is ready when every part is done", () => {
    expect(brandReadiness(BRAND)).toEqual({
      done: ["name", "palette", "type", "logo", "voice", "rules", "profiles"],
      missing: [],
      ready: true,
    });
  });

  it("lists every part missing for a new brand", () => {
    const r = brandReadiness({
      name: "New",
      promise: "",
      kit: {},
      voiceKey: null,
      hasLogo: false,
    });
    expect(r.done).toEqual([]);
    expect(r.missing).toHaveLength(7);
    expect(r.ready).toBe(false);
  });

  it("needs all six colours, both typefaces and every rule", () => {
    const r = brandReadiness({
      ...BRAND,
      kit: {
        ...BRAND.kit,
        palette: { ...PALETTE, problem: undefined },
        typefaces: { headline: "Inter" },
        treatments: { ...FULL_KIT.treatments, audio: undefined },
      },
    });
    expect(r.missing).toEqual(["palette", "type", "rules"]);
  });

  it("is not ready while the kit has issues, even with every part filled", () => {
    const r = brandReadiness({ ...BRAND, kit: { ...BRAND.kit, signature: "s".repeat(301) } });
    expect(r.missing).toEqual([]);
    expect(r.ready).toBe(false);
  });
});

describe("isEmptyKit", () => {
  it("tells an empty kit from a started one", () => {
    expect(isEmptyKit({})).toBe(true);
    expect(isEmptyKit({ signature: "x" })).toBe(false);
  });
});
