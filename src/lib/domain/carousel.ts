/**
 * Image carousels (ADR 0014): an ordered set of JPEG slides posted as one swipeable post. The
 * limits are Instagram's for carousel posts through its API. Pure: used in the browser, on the
 * server and by the content API.
 */
import { sizeLabel, type MediaIssue } from "@/lib/media/checks";

export type ContentFormat = "video" | "carousel";

export const CONTENT_FORMATS: readonly ContentFormat[] = ["video", "carousel"];

export const FORMAT_LABELS: Record<ContentFormat, string> = {
  video: "Video",
  carousel: "Image carousel",
};

export function isCarouselFormat(value: unknown): value is "carousel" {
  return value === "carousel";
}

export const CAROUSEL = {
  minSlides: 2,
  maxSlides: 20,
  maxBytes: 8 * 1024 * 1024,
  /** Width ÷ height: 4:5 (tallest) to 1.91:1 (widest). */
  minAspect: 4 / 5,
  maxAspect: 1.91,
  aspectTolerance: 0.01,
  minWidth: 320,
  maxWidth: 1440,
  /** The size slides are made at: 4:5, the most screen a feed post gets. */
  width: 1080,
  height: 1350,
  altMax: 1000,
} as const;

/** One stored slide (`media_assets.slides`). */
export interface Slide {
  /** Path in the videos bucket. */
  path: string;
  width: number;
  height: number;
  bytes: number;
  alt: string;
}

/** `media_assets.slides` as slides in order; null when the media is a video. */
export function parseSlides(value: unknown): Slide[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: Slide[] = [];
  for (const s of value as (Record<string, unknown> | null)[]) {
    if (typeof s?.path !== "string") return null;
    out.push({
      path: s.path,
      width: Number(s.width) || 0,
      height: Number(s.height) || 0,
      bytes: Number(s.bytes) || 0,
      alt: typeof s.alt === "string" ? s.alt : "",
    });
  }
  return out;
}

/** Everything wrong with a set of slides. An empty list means it can be posted as a carousel. */
export function checkSlides(
  slides: readonly { width: number; height: number; bytes: number }[],
): MediaIssue[] {
  const issues: MediaIssue[] = [];
  if (slides.length < CAROUSEL.minSlides || slides.length > CAROUSEL.maxSlides)
    issues.push({
      code: "count",
      message: `A carousel needs ${CAROUSEL.minSlides} to ${CAROUSEL.maxSlides} images; this has ${slides.length}.`,
    });
  const first = slides[0];
  slides.forEach((s, i) => {
    const aspect = s.height > 0 ? s.width / s.height : 0;
    const name = `Image ${i + 1}`;
    const tol = CAROUSEL.aspectTolerance;
    if (s.bytes > CAROUSEL.maxBytes)
      issues.push({
        code: "size",
        message: `${name} is ${sizeLabel(s.bytes)}. Each image can be up to ${sizeLabel(CAROUSEL.maxBytes)}.`,
      });
    if (aspect < CAROUSEL.minAspect - tol || aspect > CAROUSEL.maxAspect + tol)
      issues.push({
        code: "aspect",
        message: `${name} is ${s.width} × ${s.height}. Images must be between 4:5 and 1.91:1 (1080 × 1350 is best).`,
      });
    else if (first && i > 0 && Math.abs(aspect - first.width / first.height) > tol)
      issues.push({
        code: "aspect",
        message: `${name} has a different shape from the first (${s.width} × ${s.height}). Instagram crops every image to the first one's shape.`,
      });
    if (s.width < CAROUSEL.minWidth || s.width > CAROUSEL.maxWidth)
      issues.push({
        code: "width",
        message: `${name} is ${s.width} pixels wide. Images must be ${CAROUSEL.minWidth} to ${CAROUSEL.maxWidth} pixels wide.`,
      });
  });
  return issues;
}

/** What is wrong with the sizes a client says its slides have, before it uploads them. */
export function slideSizesIssue(sizes: readonly unknown[]): string | null {
  if (sizes.length < CAROUSEL.minSlides || sizes.length > CAROUSEL.maxSlides)
    return `A carousel needs ${CAROUSEL.minSlides} to ${CAROUSEL.maxSlides} images; this has ${sizes.length}.`;
  const bad = sizes.findIndex((b) => typeof b !== "number" || !Number.isInteger(b) || b <= 0);
  if (bad >= 0) return `Send image ${bad + 1}'s size in bytes.`;
  const large = sizes.findIndex((b) => (b as number) > CAROUSEL.maxBytes);
  return large >= 0
    ? `Image ${large + 1} is ${sizeLabel(sizes[large] as number)}. Each image can be up to ${sizeLabel(CAROUSEL.maxBytes)}.`
    : null;
}
