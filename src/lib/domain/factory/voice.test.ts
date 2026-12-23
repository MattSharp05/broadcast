import { describe, expect, it } from "vitest";
import { allowedVoices, isMusicOnly } from "./voice";

describe("music only (ADR 0015)", () => {
  const library = ["v1", "v2", "none"];

  it("is never picked when a routine allows any voice", () => {
    expect(allowedVoices([], library)).toEqual(["v1", "v2"]);
  });

  it("is used when the routine names it, alone or with voices", () => {
    expect(allowedVoices(["none"], library)).toEqual(["none"]);
    expect(allowedVoices(["none", "gone"], library)).toEqual(["none"]);
    expect(allowedVoices(["none", "v2"], library)).toEqual(["none", "v2"]);
  });

  it("isn't the same as a voice nobody has picked yet", () => {
    expect(isMusicOnly("none")).toBe(true);
    expect(isMusicOnly(null)).toBe(false);
    expect(isMusicOnly("")).toBe(false);
  });
});
