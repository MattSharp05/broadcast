import type { ContentFormat } from "@/lib/domain/carousel";

/** The Make tab's sections, in order. */
export type SectionId =
  | "idea"
  | "style"
  | "avatar"
  | "voice"
  | "music"
  | "render"
  | "hero"
  | "rework"
  | "caption"
  | "schedule";

const SECTIONS: readonly (readonly [SectionId, string, "unnumbered"?])[] = [
  ["idea", "Idea"],
  ["style", "Style"],
  ["avatar", "UGC avatar"],
  ["voice", "Voiceover"],
  ["music", "Music"],
  ["render", "Visuals and render"],
  ["hero", "Hero 3D assets", "unnumbered"],
  ["rework", "Rework"],
  ["caption", "Caption"],
  ["schedule", "Schedule"],
];

/** An image carousel is silent and has no avatar (ADR 0014). */
const VIDEO_ONLY: readonly SectionId[] = ["avatar", "voice", "music"];

/** The sections a post of this kind has, with their numbered titles ("4. Voiceover"). */
export function sectionsFor(format: ContentFormat): { id: SectionId; title: string }[] {
  let n = 0;
  return SECTIONS.filter(([id]) => format === "video" || !VIDEO_ONLY.includes(id)).map(
    ([id, label, unnumbered]) => ({ id, title: unnumbered ? label : `${++n}. ${label}` }),
  );
}

export function sectionTitle(id: SectionId, format: ContentFormat): string {
  return sectionsFor(format).find((s) => s.id === id)?.title ?? "";
}
