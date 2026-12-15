import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VOICES_LIBRARY } from "@/lib/voices-library";
import {
  averageWpm,
  filterVoices,
  findVoice,
  lineForTone,
  paceVerdict,
  projectName,
  stressParts,
  toneForRole,
  voiceCounts,
  type LibraryVoice,
} from "./voices-library";

const { voices, tones } = VOICES_LIBRARY;

describe("voices library mirror", () => {
  it("has unique ids and known statuses and kinds", () => {
    const ids = voices.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const v of voices) {
      expect(v.id).toMatch(/^[a-z0-9_-]+$/);
      expect(["In use", "Ready", "Candidate"]).toContain(v.status);
      expect(["Designed", "Your clone", "Stock"]).toContain(v.kind);
    }
  });

  it("gives every sample line a known tone, one line per tone", () => {
    const toneIds = tones.map((t) => t.id);
    for (const v of voices) {
      expect(v.lines.map((l) => l.tone).sort()).toEqual([...toneIds].sort());
    }
  });

  it("names only audio that exists in public/voices-library", () => {
    const files = voices.flatMap((v) => [
      v.reference?.file,
      v.reads.today?.file,
      v.reads.directed?.file,
      ...v.lines.flatMap((l) => [l.takes.today?.file, l.takes.directed?.file]),
    ]);
    const named = files.filter((p): p is string => Boolean(p));
    expect(named.length).toBeGreaterThan(0);
    for (const p of named) {
      expect(p.startsWith("/voices-library/")).toBe(true);
      expect(existsSync(join(process.cwd(), "public", p))).toBe(true);
    }
  });

  it("maps every pace.json role to a tone", () => {
    for (const role of ["hook", "mechanism", "evidence", "rest", "payoff", "signoff"]) {
      expect(toneForRole(tones, role)).toBeDefined();
    }
    expect(toneForRole(tones, "hook")?.id).toBe("hook");
    expect(toneForRole(tones, "rest")?.id).toBe("question");
    expect(toneForRole(tones, "something-new")?.id).toBe("explain");
  });
});

const take = (wpm: number) => ({
  file: "/voices-library/x.mp3",
  engine: "chatterbox" as const,
  seed: 7,
  exaggeration: 0.5,
  cfgWeight: 0.5,
  speed: 1,
  pauseBeforeS: 0,
  pauseAfterS: 0.3,
  rawWpm: wpm,
  wpm,
  pitchRangeSt: 5,
  seconds: 3,
  wordsOk: true,
  heard: "",
  peaks: [],
});

const voice = (over: Partial<LibraryVoice>): LibraryVoice => ({
  id: "v",
  name: "V",
  who: "",
  status: "Ready",
  kind: "Designed",
  engine: "Qwen3-TTS",
  design: null,
  picked: null,
  suits: "",
  avoid: "",
  usedIn: [],
  rights: null,
  reference: null,
  lines: [],
  reads: { today: null, directed: null },
  ...over,
});

describe("filterVoices and voiceCounts", () => {
  const list = [
    voice({ id: "a", status: "In use", kind: "Designed" }),
    voice({ id: "b", status: "Ready", kind: "Your clone" }),
    voice({ id: "c", status: "Candidate", kind: "Stock" }),
  ];
  it("filters by status or kind", () => {
    expect(filterVoices(list, "all")).toHaveLength(3);
    expect(filterVoices(list, "In use").map((v) => v.id)).toEqual(["a"]);
    expect(filterVoices(list, "Candidate").map((v) => v.id)).toEqual(["c"]);
    expect(filterVoices(list, "Your clone").map((v) => v.id)).toEqual(["b"]);
  });
  it("counts", () => {
    expect(voiceCounts(list)).toEqual({ total: 3, inUse: 1, candidates: 1 });
  });
  it("finds a voice by id", () => {
    expect(findVoice(list, "b")?.id).toBe("b");
    expect(findVoice(list, null)).toBeUndefined();
  });
});

describe("pace helpers", () => {
  const v = voice({
    lines: [
      {
        id: "1",
        tone: "hook",
        role: "hook",
        text: "",
        stress: [],
        direction: "",
        takes: { today: take(200), directed: take(160) },
      },
      {
        id: "2",
        tone: "explain",
        role: "mechanism",
        text: "",
        stress: [],
        direction: "",
        takes: { today: take(220), directed: null },
      },
    ],
  });
  it("averages the words a minute of one kind of take", () => {
    expect(averageWpm(v, "today")).toBe(210);
    expect(averageWpm(v, "directed")).toBe(160);
    expect(averageWpm(voice({}), "today")).toBeNull();
  });
  it("finds the line read in a tone", () => {
    expect(lineForTone(v, "explain")?.id).toBe("2");
  });
  it("calls a pace on, fast or slow within 8% of the target", () => {
    expect(paceVerdict(165, 160)).toBe("on");
    expect(paceVerdict(180, 160)).toBe("fast");
    expect(paceVerdict(140, 160)).toBe("slow");
  });
});

describe("stressParts", () => {
  it("splits out the stressed words, case-insensitively, in order", () => {
    expect(stressParts("It never sends a thing.", ["never sends"])).toEqual([
      { text: "It ", stressed: false },
      { text: "never sends", stressed: true },
      { text: " a thing.", stressed: false },
    ]);
    expect(
      stressParts("Delays are your Location.", ["delays", "location"]).filter((p) => p.stressed),
    ).toHaveLength(2);
    expect(stressParts("Plain", [])).toEqual([{ text: "Plain", stressed: false }]);
  });
});

describe("projectName", () => {
  it("reads a slug as a name", () => {
    expect(projectName("s2-monty-hall")).toBe("S2 monty hall");
  });
});
