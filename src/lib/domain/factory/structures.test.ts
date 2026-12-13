import { describe, expect, it } from "vitest";
import mirror from "@/lib/factory/structures.data";
import { recipeRows } from "./recipe";
import { STRUCTURES, STRUCTURE_IDS, structureLabel, structureRotationIssues } from "./structures";

describe("structures (mirrored from video-editor)", () => {
  it("has the six structures with unique ids and parts that add up", () => {
    expect(STRUCTURES).toHaveLength(mirror.structures.length);
    expect(STRUCTURE_IDS).toContain("misconception-correction-demo");
    expect(new Set(STRUCTURE_IDS).size).toBe(STRUCTURE_IDS.length);
    for (const s of STRUCTURES) {
      expect(s.parts).toHaveLength(s.proportions.length);
      expect(s.proportions.reduce((a, b) => a + b, 0)).toBe(100);
      expect(s.about).toMatch(/^For a viewer who /);
    }
  });
  it("labels ids, and shows unknown ones as they are", () => {
    expect(structureLabel("before-mechanism-after")).toBe("Before → mechanism → after");
    expect(structureLabel("something-new")).toBe("something-new");
    expect(structureLabel(undefined)).toBeNull();
  });
});

describe("structureRotationIssues", () => {
  const slot = (slotId: string, accountId: string, position: number, structure: string) => ({
    slotId,
    accountId,
    position,
    structure,
  });
  it("flags a structure that follows itself on one account, not across accounts", () => {
    expect(
      structureRotationIssues([
        slot("s1", "a", 1, "before-mechanism-after"),
        slot("s2", "b", 2, "before-mechanism-after"),
        slot("s3", "a", 3, "before-mechanism-after"),
      ]).map((i) => i.slotId),
    ).toEqual(["s3"]);
  });
  it("caps one structure at a third of a plan of four or more, and ignores empty ones", () => {
    const issues = structureRotationIssues([
      slot("s1", "a", 1, "before-mechanism-after"),
      slot("s2", "b", 2, "before-mechanism-after"),
      slot("s3", "c", 3, "before-mechanism-after"),
      slot("s4", "a", 4, "mystery-explanation-payoff"),
      slot("s5", "b", 5, "comparison-insight-conclusion"),
      slot("s6", "c", 6, "unexpected-fact-cause-implication"),
      slot("s7", "c", 7, ""),
    ]);
    expect(issues.map((i) => i.slotId)).toEqual(["s3"]);
    expect(issues[0]?.message).toContain("structure");
  });
});

describe("recipe rows", () => {
  it("show the structure by name", () => {
    expect(recipeRows({ structure: "comparison-insight-conclusion" })).toEqual([
      { label: "Structure", value: "Comparison → insight → conclusion" },
    ]);
  });
});
