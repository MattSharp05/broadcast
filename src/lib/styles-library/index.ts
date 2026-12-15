import type { LibraryStyle } from "@/lib/domain/styles-library";
import data from "./styles.json";

/** The styles library mirrored from video-editor (scripts/sync-styles-library.mjs). */
export const LIBRARY_STYLES = data as LibraryStyle[];
