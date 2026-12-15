import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY_STYLES } from "@/lib/styles-library";
import { filterStyles, findStyle, slideIndex, styleCounts } from "./styles-library";

describe("styles library mirror", () => {
  it("has unique ids and a known status and dimension for every style", () => {
    const ids = LIBRARY_STYLES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of LIBRARY_STYLES) {
      expect(s.id).toMatch(/^[a-z0-9-]+$/);
      expect(["In use", "Candidate"]).toContain(s.status);
      expect(["2D", "3D"]).toContain(s.dim);
    }
  });

  it("names only frames that exist in public/styles-library", () => {
    const imgs = LIBRARY_STYLES.flatMap((s) => [
      ...s.slides.map((x) => x.img),
      s.failure_img,
      ...s.examples.map((e) => e.img),
      ...s.refs.map((r) => r.img),
      ...s.versions.map((v) => v.img),
      ...s.issues.map((i) => i.img),
    ]).filter((p): p is string => Boolean(p));
    expect(imgs.length).toBeGreaterThan(0);
    for (const p of imgs) {
      expect(p.startsWith("/styles-library/")).toBe(true);
      expect(existsSync(join(process.cwd(), "public", p))).toBe(true);
    }
  });
});

describe("filterStyles", () => {
  it("keeps everything for all, and filters by dimension or status", () => {
    expect(filterStyles(LIBRARY_STYLES, "all")).toHaveLength(LIBRARY_STYLES.length);
    expect(filterStyles(LIBRARY_STYLES, "3D").every((s) => s.dim === "3D")).toBe(true);
    expect(filterStyles(LIBRARY_STYLES, "Candidate").every((s) => s.status === "Candidate")).toBe(
      true,
    );
  });

  it("counts styles in use and candidates", () => {
    const c = styleCounts(LIBRARY_STYLES);
    expect(c.inUse + c.candidates).toBe(c.total);
    expect(c.inUse).toBe(filterStyles(LIBRARY_STYLES, "In use").length);
  });
});

describe("findStyle", () => {
  it("finds a style by id and nothing for an unknown one", () => {
    expect(findStyle(LIBRARY_STYLES, "realistic-3d")?.name).toBe("Realistic 3D");
    expect(findStyle(LIBRARY_STYLES, "nope")).toBeUndefined();
  });
});

describe("slideIndex", () => {
  it("rounds the scroll offset to a slide and clamps it", () => {
    expect(slideIndex(0, 300, 3)).toBe(0);
    expect(slideIndex(290, 300, 3)).toBe(1);
    expect(slideIndex(5000, 300, 3)).toBe(2);
    expect(slideIndex(-10, 300, 3)).toBe(0);
    expect(slideIndex(100, 0, 3)).toBe(0);
  });
});
