/**
 * The voice library's entry for a video with music and no voiceover (ADR 0015, migration 0045).
 * An empty voice still means "not chosen yet".
 */
export const NO_VOICE = "none";

export const NO_VOICE_WITH_AVATAR =
  "An avatar needs a voice. Pick one, or switch the UGC avatar off.";

export function isMusicOnly(voiceKey: string | null | undefined): boolean {
  return voiceKey === NO_VOICE;
}

/** The voices a plan may use. Music only is opt-in: "any voice" never means no voice. */
export function allowedVoices(chosen: readonly string[], library: readonly string[]): string[] {
  return chosen.length
    ? chosen.filter((k) => library.includes(k))
    : library.filter((k) => !isMusicOnly(k));
}
