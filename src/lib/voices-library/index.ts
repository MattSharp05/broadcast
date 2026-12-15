import type { VoicesLibrary } from "@/lib/domain/voices-library";
import data from "./voices.json";

/** The voice library mirrored from video-editor (scripts/sync-voices-library.mjs). */
export const VOICES_LIBRARY = data as VoicesLibrary;
