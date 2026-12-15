/**
 * The Styles tab's library of video styles (BC-62): types for the mirror of video-editor's styles
 * library (`src/lib/styles-library/styles.json`, scripts/sync-styles-library.mjs) and the pure
 * helpers the tab uses. Video-editor is the source of truth; nothing here is stored in the database.
 */

export type StyleStatus = "In use" | "Candidate";
export type StyleDim = "2D" | "3D";

export interface StyleSlide {
  img: string;
  /** The video the frame came from, shown under the carousel dots. */
  from: string;
}

export interface StyleExample {
  title: string;
  date: string;
  length: string;
  format: string;
  img: string | null;
  note: string;
  stats: null;
  cost: string;
}

export interface StyleMade {
  skill: string;
  pages: string[];
  kit: string[];
  tools: string[];
  palette: string[];
  type: string;
  light: string;
  camera: string;
  fps: string;
  sound: string;
  cost: string;
}

export interface StyleRef {
  img: string | null;
  title: string;
  note: string;
  url?: string;
}

export interface StyleVersion {
  label: string;
  date: string;
  img: string | null;
  change: string;
}

export interface StyleIssue {
  text: string;
  who: string;
  date: string;
  img: string | null;
}

export interface LibraryStyle {
  id: string;
  name: string;
  status: StyleStatus;
  dim: StyleDim;
  slides: StyleSlide[];
  summary: string;
  suits: string[];
  avoid: string[];
  signature: string;
  failure: string;
  failure_img: string | null;
  failure_note: string;
  examples: StyleExample[];
  made: StyleMade;
  refs: StyleRef[];
  /** The style brief a Factory session receives; for a candidate, the demo's own brief. */
  brief: string;
  /** Heading over the brief when it isn't the usual one (e.g. a kit's own brief pattern). */
  brief_title?: string;
  /** Candidates only: the demo's shot plan (first row is the header) and production rules. */
  shotplan?: string[][];
  /** Heading over the shot plan when it isn't a demo's shot plan. */
  shotplan_title?: string;
  rules?: string[];
  versions: StyleVersion[];
  issues: StyleIssue[];
  lessons: string[];
}

export type StyleFilter = "all" | StyleDim | StyleStatus;

export const STYLE_FILTERS: readonly { value: StyleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "3D", label: "3D" },
  { value: "2D", label: "2D" },
  { value: "In use", label: "In use" },
  { value: "Candidate", label: "Candidates" },
];

export function filterStyles(styles: readonly LibraryStyle[], filter: StyleFilter): LibraryStyle[] {
  if (filter === "all") return [...styles];
  return styles.filter((s) => s.dim === filter || s.status === filter);
}

export function styleCounts(styles: readonly LibraryStyle[]): {
  total: number;
  inUse: number;
  candidates: number;
} {
  const inUse = styles.filter((s) => s.status === "In use").length;
  return { total: styles.length, inUse, candidates: styles.length - inUse };
}

export function findStyle(styles: readonly LibraryStyle[], id: string): LibraryStyle | undefined {
  return styles.find((s) => s.id === id);
}

/** The slide a carousel shows, from its scroll offset (0 while it has no width yet). */
export function slideIndex(scrollLeft: number, width: number, count: number): number {
  if (width <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(scrollLeft / width)));
}
