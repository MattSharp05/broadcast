/** At most `max` characters of `text`, never cutting an emoji or accented letter in half. */
export function clip(text: string, max: number): string {
  const segments = Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text));
  if (segments.length <= max) return text;
  return segments
    .slice(0, max)
    .map((s) => s.segment)
    .join("");
}

/** How many characters `text` has, counting an emoji or accented letter as one. */
export function length(text: string): number {
  return Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)).length;
}
