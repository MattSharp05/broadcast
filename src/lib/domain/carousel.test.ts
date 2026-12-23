import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { jpegSize } from "@/lib/media/jpeg";
import { CAROUSEL, checkSlides, parseSlides, slideSizesIssue } from "./carousel";
import { STYLES_3D, styleLook } from "./factory/looks";
import { ALL_STYLES } from "./factory/styles";

const slide = { width: 1080, height: 1350, bytes: 200_000 };
const file = (name: string) =>
  new Uint8Array(readFileSync(join(process.cwd(), "tests/fixtures/image", name)));

describe("checkSlides", () => {
  it("accepts 2 to 20 slides of one shape", () => {
    expect(checkSlides([slide, slide])).toEqual([]);
    expect(checkSlides(Array.from({ length: 20 }, () => slide))).toEqual([]);
  });
  it.each([
    ["one slide", [slide]],
    ["21 slides", Array.from({ length: 21 }, () => slide)],
    ["a 9:16 slide", [slide, { ...slide, height: 1920 }]],
    ["mixed shapes", [slide, { ...slide, height: 1080 }]],
    ["a slide over 8 MB", [slide, { ...slide, bytes: CAROUSEL.maxBytes + 1 }]],
    ["a tiny slide", [slide, { width: 200, height: 250, bytes: 10 }]],
  ])("refuses %s", (_, slides) => {
    expect(checkSlides(slides).length).toBeGreaterThan(0);
  });
});

describe("parseSlides", () => {
  it("reads stored slides; a video, junk or a slide without a path is null", () => {
    const stored = { path: "ws/slides/a-01.jpg", ...slide, alt: "x" };
    expect(parseSlides([stored])).toEqual([stored]);
    for (const v of [null, [], "x", [null], [{ width: 1 }], [3]]) expect(parseSlides(v)).toBeNull();
  });
});

it("slideSizesIssue names the slide that is wrong", () => {
  expect(slideSizesIssue([1, 2])).toBeNull();
  expect(slideSizesIssue([1])).toMatch(/2 to 20/);
  expect(slideSizesIssue([1, "2"])).toMatch(/image 2/);
  expect(slideSizesIssue([1, CAROUSEL.maxBytes + 1])).toMatch(/Image 2/);
});

describe("jpegSize", () => {
  it("reads the size from the file's bytes", () => {
    expect(jpegSize(file("slide-1.jpg"))).toEqual({ width: 1200, height: 1600 });
    expect(jpegSize(file("square.jpg"))).toEqual({ width: 1080, height: 1080 });
  });
  it("refuses a PNG and a cut-off JPEG", () => {
    expect(() => jpegSize(file("slide-2.png"))).toThrow();
    expect(() => jpegSize(file("slide-1.jpg").subarray(0, 40))).toThrow();
  });
});

it("every 3D style is a real style, and others are 2D", () => {
  const keys = ALL_STYLES.map((s) => s.key);
  for (const key of STYLES_3D) expect(keys).toContain(key);
  expect(styleLook("handmade-2d")).toBe("2d");
});
