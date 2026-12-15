// Mirrors video-editor's voice library (lab/voice-picker/library: voices.json, tones.json,
// sample-script.json and the takes in samples/, made by tone_samples.py) into
// src/lib/voices-library/voices.json and public/voices-library/. video-editor is the source of
// truth: change a voice, a tone or the sample script there, regenerate its takes, then sync.
// Usage: node scripts/sync-voices-library.mjs [path to the video-editor checkout]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const repo = resolve(process.argv[2] ?? "../video-editor");
const lib = join(repo, "lab/voice-picker/library");
if (!existsSync(join(lib, "tones.json"))) {
  console.error(
    `No voice library at ${lib}. Pass the video-editor checkout as the first argument.`,
  );
  process.exit(1);
}
const read = (f) => JSON.parse(readFileSync(join(lib, f), "utf8"));
const library = read("voices.json");
const tones = read("tones.json").tones;
const script = read("sample-script.json");
const index = existsSync(join(lib, "samples/index.json")) ? read("samples/index.json") : {};

const root = fileURLToPath(new URL("..", import.meta.url));
const pub = join(root, "public/voices-library");
rmSync(pub, { recursive: true, force: true });
mkdirSync(pub, { recursive: true });

let files = 0;
const copy = (rel) => {
  const name = rel.replaceAll("/", "-");
  copyFileSync(join(lib, "samples", rel), join(pub, name));
  files += 1;
  return `/voices-library/${name}`;
};
// The reference clip, as a small mp3 the page can play.
const refClip = (key, ref) => {
  const name = `${key}-reference.mp3`;
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    join(lib, ref),
    "-ac",
    "1",
    "-b:a",
    "64k",
    join(pub, name),
  ]);
  files += 1;
  const secs = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    join(pub, name),
  ]);
  return { file: `/voices-library/${name}`, seconds: Math.round(Number(secs) * 10) / 10 };
};

const STATUS = { "in-use": "In use", ready: "Ready", candidate: "Candidate" };
const KIND = { designed: "Designed", clone: "Your clone", stock: "Stock" };
const ENGINE = { qwen: "Qwen3-TTS", chatterbox: "Chatterbox", kokoro: "Kokoro" };

const take = (t) =>
  t && {
    file: copy(t.file),
    engine: t.applied.engine,
    seed: t.applied.seed ?? null,
    exaggeration: t.applied.exaggeration ?? null,
    cfgWeight: t.applied.cfg_weight ?? null,
    speed: t.applied.speed,
    pauseBeforeS: t.applied.pause_before_s,
    pauseAfterS: t.applied.pause_after_s,
    rawWpm: t.raw_wpm,
    wpm: t.wpm,
    pitchRangeSt: t.pitch_range_st,
    seconds: t.seconds,
    wordsOk: t.words_ok,
    heard: t.heard,
    peaks: t.peaks ?? [],
  };

const voices = Object.entries(library.voices).map(([id, v]) => {
  const got = index[id] ?? {};
  return {
    id,
    name: v.name ?? v.label,
    who: v.who ?? v.tags ?? "",
    status: STATUS[v.status] ?? "Candidate",
    kind: KIND[v.kind] ?? "Designed",
    engine: ENGINE[v.engine] ?? "Qwen3-TTS",
    design: v.design ?? null,
    picked: v.picked ?? null,
    suits: v.suits ?? "",
    avoid: v.avoid ?? "",
    usedIn: v.used_in ?? [],
    rights: v.rights ?? null,
    reference: v.ref ? { ...refClip(id, v.ref), text: v.ref_text } : null,
    lines: script.lines.map((l) => ({
      id: l.id,
      tone: l.tone,
      role: l.role,
      text: l.text,
      stress: l.stress ?? [],
      direction: l.direction,
      takes: { today: take(got[l.id]?.today) ?? null, directed: take(got[l.id]?.directed) ?? null },
    })),
    reads: {
      today: got.read?.today
        ? { file: copy(got.read.today.file), seconds: got.read.today.seconds }
        : null,
      directed: got.read?.directed
        ? { file: copy(got.read.directed.file), seconds: got.read.directed.seconds }
        : null,
    },
  };
});

const out = join(root, "src/lib/voices-library/voices.json");
mkdirSync(dirname(out), { recursive: true });
const data = {
  script: { title: script.title },
  tones: tones.map((t) => ({
    id: t.id,
    name: t.name,
    roles: t.roles,
    when: t.when,
    direction: t.direction,
    exaggeration: t.chatterbox.exaggeration,
    cfgWeight: t.chatterbox.cfg_weight,
    targetWpm: t.target_wpm,
    pauseBeforeS: t.pause_before_s,
    pauseAfterS: t.pause_after_s,
  })),
  voices,
};
writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
execFileSync("pnpm", ["exec", "prettier", "--write", out], { stdio: "ignore", cwd: root });
console.log(
  `Synced ${voices.length} voices, ${tones.length} tones and ${files} audio files into ${out} and ${pub}`,
);
