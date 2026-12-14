import { describe, expect, it } from "vitest";
import mirror from "@/lib/factory/hook-types.data";
import { recipeRows } from "./recipe";
import {
  CREATOR_FORMULAS,
  VERBAL_TECHNIQUES,
  VISUAL_APPROACHES,
  HOOK_WORDS_MAX,
  hookLabel,
  hookLengthIssue,
  techniqueRotationIssues,
  techniquesFor,
  wordCount,
} from "./hook-types";

describe("hook length (one number for the planner and the hook rules)", () => {
  it("counts words, contractions as one", () => {
    expect(wordCount("You've been wrong about this your whole life.")).toBe(8);
    expect(wordCount("  ")).toBe(0);
    expect(wordCount("3 apps — one extra hour.")).toBe(5);
  });
  it("allows 12 words, not 13", () => {
    expect(HOOK_WORDS_MAX).toBe(12);
    expect(hookLengthIssue("a ".repeat(12))).toBeNull();
    expect(hookLengthIssue("a ".repeat(13))).toMatch(/13 words; keep it to 12/);
  });
});

describe("hook techniques (mirrored from video-editor)", () => {
  it("has the explainer set, the frame-0 approaches and the creator formulas, ids unique", () => {
    expect(VERBAL_TECHNIQUES).toHaveLength(mirror.verbal.length);
    expect(VERBAL_TECHNIQUES.map((t) => t.id)).toContain("refutation");
    expect(VISUAL_APPROACHES.map((t) => t.id)).toContain("subject-alive");
    expect(CREATOR_FORMULAS.map((t) => t.id)).toContain("cost-confession");
    const ids = [...VERBAL_TECHNIQUES, ...VISUAL_APPROACHES, ...CREATOR_FORMULAS].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("offers the creator formulas only to avatar routines", () => {
    expect(techniquesFor(false)).toBe(VERBAL_TECHNIQUES);
    expect(techniquesFor(true)).toBe(CREATOR_FORMULAS);
  });
  it("labels ids, and shows unknown ones as they are", () => {
    expect(hookLabel("predict-first")).toBe("Predict first");
    expect(hookLabel("something-new")).toBe("something-new");
    expect(hookLabel(null)).toBeNull();
  });
});

describe("techniqueRotationIssues", () => {
  const slot = (slotId: string, accountId: string, position: number, technique: string) => ({
    slotId,
    accountId,
    position,
    technique,
  });
  it("flags a technique that follows itself on one account, not across accounts", () => {
    expect(
      techniqueRotationIssues([
        slot("s1", "a", 1, "refutation"),
        slot("s2", "b", 2, "refutation"),
        slot("s3", "a", 3, "refutation"),
      ]).map((i) => i.slotId),
    ).toEqual(["s3"]);
  });
  it("caps one technique at a third of a plan of four or more", () => {
    const issues = techniqueRotationIssues([
      slot("s1", "a", 1, "refutation"),
      slot("s2", "b", 2, "refutation"),
      slot("s3", "c", 3, "refutation"),
      slot("s4", "a", 4, "mystery"),
      slot("s5", "b", 5, "gap-question"),
      slot("s6", "c", 6, "predict-first"),
    ]);
    expect(issues.map((i) => i.slotId)).toEqual(["s3"]);
  });
});

describe("recipe rows", () => {
  it("show the hook technique and opening picture by name", () => {
    const rows = recipeRows({
      hook: "Bats aren't blind.",
      hook_technique: "refutation",
      visual_hook: "subject-alive",
    });
    expect(rows).toEqual([
      { label: "Hook", value: "Bats aren't blind." },
      { label: "Hook technique", value: "Refutation (most people think... but actually)" },
      { label: "Opening picture", value: "Subject alive at frame 0" },
    ]);
  });
});
