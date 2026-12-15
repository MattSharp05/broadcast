/**
 * The Voices tab's library of voices: types for the mirror of video-editor's voice library
 * (`src/lib/voices-library/voices.json`, scripts/sync-voices-library.mjs) and the pure helpers the
 * tab uses. Video-editor is the source of truth; nothing here is stored in the database.
 *
 * A voice is an identity read in five tones. A line's tone comes from its pace.json role, so every
 * film is directed the same way. Each sample line has two takes: "today" (how our films sound
 * now: Qwen3-TTS cloned from the voice's reference, with the pacing cap) and "directed" (the tone
 * applied: Chatterbox with the tone's exaggeration and CFG, then the tone's speed and pauses).
 */

export type VoiceStatus = "In use" | "Ready" | "Candidate";
export type VoiceKind = "Designed" | "Your clone" | "Stock";
export type TakeKind = "today" | "directed";

export interface VoiceTone {
  id: string;
  name: string;
  /** The pace.json roles read in this tone. */
  roles: string[];
  when: string;
  /** The direction, in words, for the script and for the listener. */
  direction: string;
  /** What the directed engine (Chatterbox) receives. */
  exaggeration: number;
  cfgWeight: number;
  /** What the speed step aims for after generation. */
  targetWpm: number;
  pauseBeforeS: number;
  pauseAfterS: number;
}

export interface VoiceTake {
  file: string;
  engine: "qwen" | "chatterbox" | "kokoro";
  seed: number | null;
  exaggeration: number | null;
  cfgWeight: number | null;
  /** The pitch-keeping speed change applied after generation (1 = none). */
  speed: number;
  pauseBeforeS: number;
  pauseAfterS: number;
  /** Words a minute as generated, then as delivered. */
  rawWpm: number;
  wpm: number;
  /** 10th to 90th percentile of the voiced pitch, in semitones; flat reads sit low. */
  pitchRangeSt: number;
  seconds: number;
  /** The speech recogniser heard every word of the line. */
  wordsOk: boolean;
  heard: string;
  /** 0-1 levels for the waveform. */
  peaks: number[];
}

export interface VoiceLine {
  id: string;
  tone: string;
  role: string;
  text: string;
  /** Words the direction leans on, shown in gold. */
  stress: string[];
  direction: string;
  takes: Record<TakeKind, VoiceTake | null>;
}

export interface VoiceRead {
  file: string;
  seconds: number;
}

export interface LibraryVoice {
  id: string;
  name: string;
  who: string;
  status: VoiceStatus;
  kind: VoiceKind;
  engine: "Qwen3-TTS" | "Chatterbox" | "Kokoro";
  /** The VoiceDesign prompt it was made from, for the record. */
  design: string | null;
  picked: string | null;
  suits: string;
  avoid: string;
  /** Project slugs in video-editor that used it. */
  usedIn: string[];
  rights: string | null;
  reference: { file: string; seconds: number; text: string } | null;
  lines: VoiceLine[];
  reads: Record<TakeKind, VoiceRead | null>;
}

export interface VoicesLibrary {
  script: { title: string };
  tones: VoiceTone[];
  voices: LibraryVoice[];
}

export type VoiceFilter = "all" | "In use" | VoiceKind | "Candidate";

export const VOICE_FILTERS: readonly { value: VoiceFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "In use", label: "In use" },
  { value: "Designed", label: "Designed" },
  { value: "Your clone", label: "Your clone" },
  { value: "Stock", label: "Stock" },
  { value: "Candidate", label: "Candidates" },
];

export function filterVoices(voices: readonly LibraryVoice[], filter: VoiceFilter): LibraryVoice[] {
  if (filter === "all") return [...voices];
  if (filter === "In use" || filter === "Candidate")
    return voices.filter((v) => v.status === filter);
  return voices.filter((v) => v.kind === filter);
}

export function voiceCounts(voices: readonly LibraryVoice[]): {
  total: number;
  inUse: number;
  candidates: number;
} {
  return {
    total: voices.length,
    inUse: voices.filter((v) => v.status === "In use").length,
    candidates: voices.filter((v) => v.status === "Candidate").length,
  };
}

export function findVoice(voices: readonly LibraryVoice[], id: string | null | undefined) {
  return id ? voices.find((v) => v.id === id) : undefined;
}

/** The tone a pace.json role is read in (explain for any role no tone names). */
export function toneForRole(tones: readonly VoiceTone[], role: string): VoiceTone | undefined {
  return tones.find((t) => t.roles.includes(role)) ?? tones.find((t) => t.id === "explain");
}

/** The voice's line in a tone (the sample script has one line per tone). */
export function lineForTone(voice: LibraryVoice, tone: string): VoiceLine | undefined {
  return voice.lines.find((l) => l.tone === tone);
}

/** Average words a minute over a voice's takes of one kind; null when it has none yet. */
export function averageWpm(voice: LibraryVoice, kind: TakeKind): number | null {
  const wpm = voice.lines.map((l) => l.takes[kind]?.wpm).filter((n): n is number => n != null);
  return wpm.length ? Math.round(wpm.reduce((a, b) => a + b, 0) / wpm.length) : null;
}

export type PaceVerdict = "on" | "fast" | "slow";

/** Within 8% of the tone's target is on pace. */
export function paceVerdict(wpm: number, target: number): PaceVerdict {
  if (wpm > target * 1.08) return "fast";
  if (wpm < target * 0.92) return "slow";
  return "on";
}

/** Splits a line into plain and stressed parts, in order, for the gold highlight. */
export function stressParts(
  text: string,
  stress: readonly string[],
): { text: string; stressed: boolean }[] {
  const marks = stress.filter(Boolean);
  if (!marks.length) return [{ text, stressed: false }];
  const esc = marks.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${esc.join("|")})`, "gi");
  return text
    .split(re)
    .filter((p) => p !== "")
    .map((p) => ({ text: p, stressed: marks.some((m) => m.toLowerCase() === p.toLowerCase()) }));
}

/** "how-it-works-01" -> "How it works 01", the way the Styles tab names videos. */
export function projectName(slug: string): string {
  const s = slug.replaceAll("-", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
