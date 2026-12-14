/**
 * Version reports (pure; playbook Ch 2, 6, 8, 9; video-editor `lab/playbook/contracts.md`): the
 * measured checks a render carries (`qa`), the fresh visual reviewer's rubric (`visual_score`),
 * review stills and contact sheet, and the session's revision log (`revisions`). The render
 * checkpoint and `POST /versions` both send them; Broadcast keeps them per version.
 *
 * A field of the wrong shape (qa not a list, visual_score not an object…) is refused, so the
 * session can fix it at once; inside a field, bad entries are dropped and long text is cut.
 */

export const QA_CATEGORIES = [
  "pacing",
  "timing",
  "sync",
  "sound",
  "script",
  "facts",
  "visual",
] as const;
export type QaCategory = (typeof QA_CATEGORIES)[number] | "other";
export type QaStatus = "pass" | "warn" | "fail";

export interface QaRecord {
  id: string;
  /** One of QA_CATEGORIES; anything else is kept as "other" (never dropped: it may be a fail). */
  category: QaCategory;
  status: QaStatus;
  measured: string;
  threshold: string;
  note: string | null;
}

export const VISUAL_CRITERIA = [
  "frame0",
  "safe_area",
  "contrast",
  "tokens",
  "highlight",
  "script",
  "facts",
] as const;
export type VisualCriterion = (typeof VISUAL_CRITERIA)[number];

export const VISUAL_LABELS: Record<VisualCriterion, string> = {
  frame0: "Frame 0",
  safe_area: "Safe area",
  contrast: "Contrast",
  tokens: "Brand tokens",
  highlight: "One highlight",
  script: "Matches the script",
  facts: "Matches the facts",
};

/** The rubric passes at 12 of 14 with no criterion at 0. */
export const VISUAL_PASS_TOTAL = 12;

export interface VisualScore {
  scores: Partial<Record<VisualCriterion, number>>;
  /** Recomputed from the scores (the session's own total is advisory). */
  total: number;
  /** Highest possible total for the criteria scored (14 with all seven). */
  max: number;
  /** total ≥ 12, every one of the seven scored, none at 0. */
  passed: boolean;
  /** What the session said `passed` was (null when it sent none). Kept to flag a disagreement. */
  claimedPassed: boolean | null;
  notes: string[];
}

export interface ReviewStill {
  url: string;
  tS: number | null;
  caption: string;
}

export interface RevisionNote {
  stage: string;
  reason: string;
}

export interface SessionRevisions {
  voiceTakes: number | null;
  renders: number | null;
  sessions: number | null;
  fixPasses: number | null;
  minutes: number | null;
  notes: RevisionNote[];
}

export interface VersionReport {
  qa: QaRecord[] | null;
  visualScore: VisualScore | null;
  stills: ReviewStill[];
  contactSheet: string | null;
  revisions: SessionRevisions | null;
}

export const QA_MAX = 80;
export const STILLS_MAX = 40;
export const QA_NOTE_MAX = 300;
const NOTES_MAX = 10;
const REVISION_NOTES_MAX = 30;
const COUNT_MAX = 100_000;

const text = (v: unknown, max: number): string => {
  if (typeof v === "string") return v.trim().slice(0, max);
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v === "boolean") return String(v);
  return "";
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const absent = (v: unknown) => v === undefined || v === null;

/** A stored file the page can sign (`storage:…`), an https URL, or a public path. */
function fileRef(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 1000) return null;
  if (s.startsWith("storage:") || s.startsWith("https://") || /^\/[^/]/.test(s)) return s;
  return null;
}

function count(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return Math.min(COUNT_MAX, Math.round(v));
}

/** The check records of qa-render.json; invalid ones dropped, at most 80 kept. */
export function parseQa(value: unknown): QaRecord[] {
  if (!Array.isArray(value)) return [];
  const out: QaRecord[] = [];
  for (const raw of value) {
    if (out.length >= QA_MAX) break;
    if (!isObject(raw)) continue;
    const id = text(raw.id, 80);
    const status = raw.status;
    if (!id || (status !== "pass" && status !== "warn" && status !== "fail")) continue;
    const cat = typeof raw.category === "string" ? raw.category.trim().toLowerCase() : "";
    const note = text(raw.note, QA_NOTE_MAX);
    out.push({
      id,
      category: (QA_CATEGORIES as readonly string[]).includes(cat) ? (cat as QaCategory) : "other",
      status,
      measured: text(raw.measured, 120),
      threshold: text(raw.threshold, 120),
      note: note || null,
    });
  }
  return out;
}

export function parseVisualScore(value: unknown): VisualScore | null {
  if (!isObject(value)) return null;
  const raw = isObject(value.scores) ? value.scores : {};
  const scores: Partial<Record<VisualCriterion, number>> = {};
  for (const key of VISUAL_CRITERIA) {
    const s = raw[key];
    if (typeof s === "number" && Number.isFinite(s))
      scores[key] = Math.max(0, Math.min(2, Math.round(s)));
  }
  const values = Object.values(scores);
  const total = values.reduce((a, b) => a + b, 0);
  const notes = Array.isArray(value.notes)
    ? value.notes
        .map((n) => text(n, QA_NOTE_MAX))
        .filter(Boolean)
        .slice(0, NOTES_MAX)
    : [];
  // Stored rows keep the session's word as claimed_passed (`passed` is then the recomputed one).
  const claimed =
    typeof value.claimed_passed === "boolean"
      ? value.claimed_passed
      : value.claimed_passed === null
        ? null
        : typeof value.passed === "boolean"
          ? value.passed
          : null;
  return {
    scores,
    total,
    max: values.length * 2,
    passed:
      values.length === VISUAL_CRITERIA.length &&
      total >= VISUAL_PASS_TOTAL &&
      values.every((v) => v > 0),
    claimedPassed: claimed,
    notes,
  };
}

/**
 * When the session's `passed` disagrees with its own scores, the line for the activity feed
 * (Broadcast keeps the recomputed verdict; BC-61). Null when they agree or it sent none.
 */
export function visualScoreDisagreement(v: VisualScore | null): string | null {
  if (v?.claimedPassed == null || v.claimedPassed === v.passed) return null;
  const zeros = VISUAL_CRITERIA.filter((k) => v.scores[k] === 0);
  const missing = VISUAL_CRITERIA.filter((k) => v.scores[k] === undefined);
  const why = v.passed
    ? `its scores pass (${v.total} of ${v.max})`
    : [
        `${v.total} of ${VISUAL_CRITERIA.length * 2}`,
        ...(zeros.length ? [`${zeros.join(", ")} at 0`] : []),
        ...(missing.length ? [`${missing.join(", ")} not scored`] : []),
      ].join(", ");
  return v.passed
    ? `The visual score said failed, but ${why}: kept as passed.`
    : `The visual score said passed, but its scores fail (${why}; needs ${VISUAL_PASS_TOTAL}+ and no 0): kept as failed.`;
}

export function parseStills(value: unknown): ReviewStill[] {
  if (!Array.isArray(value)) return [];
  const out: ReviewStill[] = [];
  for (const raw of value) {
    if (out.length >= STILLS_MAX) break;
    if (!isObject(raw)) continue;
    const url = fileRef(raw.url);
    if (!url) continue;
    const t = raw.t_s;
    out.push({
      url,
      tS:
        typeof t === "number" && Number.isFinite(t) && t >= 0 ? Math.round(t * 1000) / 1000 : null,
      caption: text(raw.caption, 200),
    });
  }
  return out;
}

export function parseRevisions(value: unknown): SessionRevisions | null {
  if (!isObject(value)) return null;
  const notes = Array.isArray(value.notes)
    ? value.notes
        .filter(isObject)
        .map((n) => ({ stage: text(n.stage, 40), reason: text(n.reason, QA_NOTE_MAX) }))
        .filter((n) => n.reason)
        .slice(0, REVISION_NOTES_MAX)
    : [];
  return {
    voiceTakes: count(value.voice_takes),
    renders: count(value.renders),
    sessions: count(value.sessions),
    fixPasses: count(value.fix_passes),
    minutes: count(value.minutes),
    notes,
  };
}

/**
 * The report fields of a render checkpoint's output or a `POST /versions` body. Absent fields
 * are null (or empty); a field of the wrong type is an error naming it.
 */
export function parseVersionReport(
  body: Record<string, unknown>,
): { ok: true; value: VersionReport } | { ok: false; error: string } {
  if (!absent(body.qa) && !Array.isArray(body.qa))
    return { ok: false, error: "qa is a list of check records (the checks of qa-render.json)." };
  if (!absent(body.visual_score) && !isObject(body.visual_score))
    return {
      ok: false,
      error: "visual_score is an object: {scores: {frame0, …}, total, passed, notes}.",
    };
  if (!absent(body.stills) && !Array.isArray(body.stills))
    return { ok: false, error: "stills is a list of {url, t_s, caption}." };
  if (!absent(body.contact_sheet) && !fileRef(body.contact_sheet))
    return { ok: false, error: "contact_sheet is a storage: path from /assets." };
  if (!absent(body.revisions) && !isObject(body.revisions))
    return {
      ok: false,
      error:
        "revisions is an object: {voice_takes, renders, sessions, fix_passes, minutes, notes}.",
    };
  return {
    ok: true,
    value: {
      qa: absent(body.qa) ? null : parseQa(body.qa),
      visualScore: parseVisualScore(body.visual_score),
      stills: parseStills(body.stills),
      contactSheet: fileRef(body.contact_sheet),
      revisions: parseRevisions(body.revisions),
    },
  };
}

/** The columns of production_versions a report fills (stored shapes use the API's names). */
export function reportColumns(r: VersionReport) {
  return {
    qa: r.qa,
    visual_score: r.visualScore
      ? {
          scores: r.visualScore.scores,
          total: r.visualScore.total,
          max: r.visualScore.max,
          passed: r.visualScore.passed,
          claimed_passed: r.visualScore.claimedPassed,
          notes: r.visualScore.notes,
        }
      : null,
    stills: r.stills.map((s) => ({ url: s.url, t_s: s.tS, caption: s.caption })),
    contact_sheet_path: r.contactSheet,
    revisions: r.revisions
      ? {
          voice_takes: r.revisions.voiceTakes,
          renders: r.revisions.renders,
          sessions: r.revisions.sessions,
          fix_passes: r.revisions.fixPasses,
          minutes: r.revisions.minutes,
          notes: r.revisions.notes,
        }
      : null,
  };
}

/** Reads the stored columns back (they were checked on the way in; parsed again to be safe). */
export function storedReport(row: {
  qa: unknown;
  visual_score: unknown;
  stills: unknown;
  contact_sheet_path: string | null;
  revisions: unknown;
}): VersionReport {
  return {
    qa: Array.isArray(row.qa) ? parseQa(row.qa) : null,
    visualScore: parseVisualScore(row.visual_score),
    stills: parseStills(row.stills),
    contactSheet: row.contact_sheet_path,
    revisions: parseRevisions(row.revisions),
  };
}

export interface QaSummary {
  pass: number;
  warn: number;
  fail: number;
}

export function summarizeQa(qa: readonly QaRecord[] | null): QaSummary {
  const s = { pass: 0, warn: 0, fail: 0 };
  for (const r of qa ?? []) s[r.status] += 1;
  return s;
}

/** The ids of the failing checks, in the order they came. */
export function failingIds(qa: readonly QaRecord[] | null): string[] {
  return (qa ?? []).filter((r) => r.status === "fail").map((r) => r.id);
}

const RANK: Record<QaStatus, number> = { fail: 0, warn: 1, pass: 2 };

export interface QaGroup {
  category: QaCategory;
  worst: QaStatus;
  records: QaRecord[];
}

/** Records grouped by category: categories with a fail first, then warns; fails first inside. */
export function groupQa(qa: readonly QaRecord[] | null): QaGroup[] {
  const order: QaCategory[] = [...QA_CATEGORIES, "other"];
  const groups = new Map<QaCategory, QaRecord[]>();
  for (const r of qa ?? []) groups.set(r.category, [...(groups.get(r.category) ?? []), r]);
  return [...groups.entries()]
    .map(([category, records]) => {
      const sorted = [...records].sort((a, b) => RANK[a.status] - RANK[b.status]);
      return { category, worst: sorted[0]?.status ?? "pass", records: sorted };
    })
    .sort(
      (a, b) =>
        RANK[a.worst] - RANK[b.worst] || order.indexOf(a.category) - order.indexOf(b.category),
    );
}

export const QA_CATEGORY_LABELS: Record<QaCategory, string> = {
  pacing: "Pacing",
  timing: "Timing",
  sync: "Sync",
  sound: "Sound",
  script: "Script",
  facts: "Facts",
  visual: "Visual",
  other: "Other",
};

// ───────────────────────────── the revision log ─────────────────────────────

export type RunKind = "first" | "redo" | "revise";
export type RunOutcome = "running" | "done" | "failed";

export interface StepRunFact {
  step: string;
  kind: RunKind;
  reason: string | null;
  outcome: RunOutcome;
  startedAt: string;
  finishedAt: string | null;
}

export interface ReworkFact {
  target: string;
  ref: string | null;
  note: string;
  status: string;
  createdAt: string;
}

export interface VersionFact {
  number: number;
  madeBy: string;
  createdAt: string;
  qa: readonly QaRecord[] | null;
  revisions: SessionRevisions | null;
}

export type LogKind = "run" | "redo" | "retry" | "revise" | "rework" | "qa" | "session" | "slot";

export interface LogEntry {
  at: string;
  kind: LogKind;
  title: string;
  detail: string | null;
  /** The run failed, a check failed, the slot was skipped: shown in the fail colour. */
  bad: boolean;
}

/** Notes the routine builder writes when it redoes a video on its own (ADR 0009). */
const RETRY_PREFIXES = ["Automatic retry", "Fix what your check found", "Fix before posting"];

export function isRoutineRetry(reason: string | null): boolean {
  return Boolean(reason && RETRY_PREFIXES.some((p) => reason.replace(/^Redo: /, "").startsWith(p)));
}

const STEP_LABELS: Record<string, string> = {
  idea: "Idea",
  script: "Script",
  style: "Style",
  visuals: "Visuals",
  face_quote: "Avatar quote",
  render: "Render",
  revise: "Revise",
};

/** "12 min", "45 s", "1 h 5 min". */
export function durationLabel(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

function runSeconds(r: StepRunFact): number | null {
  if (!r.finishedAt) return null;
  return Math.max(0, (Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000);
}

/**
 * Everything Broadcast knows about how a video was made and fixed, newest first: each step run
 * (first runs, redos with their note, routine retries, revise sessions), Matthew's reworks, QA
 * fails per version, the session's own revision counts, and the routine slot's end (skipped or
 * failed).
 */
export function revisionLog(input: {
  runs: readonly StepRunFact[];
  reworks: readonly ReworkFact[];
  versions: readonly VersionFact[];
  slot: { status: string; message: string | null; updatedAt: string } | null;
}): LogEntry[] {
  const out: LogEntry[] = [];
  for (const r of input.runs) {
    const label = STEP_LABELS[r.step] ?? r.step;
    const secs = runSeconds(r);
    const took =
      r.outcome === "running"
        ? "still running"
        : `${r.outcome === "failed" ? "failed after" : "took"} ${durationLabel(secs ?? 0)}`;
    const kind: LogKind =
      r.kind === "revise"
        ? "revise"
        : r.kind === "redo"
          ? isRoutineRetry(r.reason)
            ? "retry"
            : "redo"
          : "run";
    const title =
      kind === "revise"
        ? `Revise session (${took})`
        : kind === "retry"
          ? `${label}: routine retry (${took})`
          : kind === "redo"
            ? `${label}: redo (${took})`
            : `${label} (${took})`;
    out.push({
      at: r.startedAt,
      kind,
      title,
      detail: r.reason,
      bad: r.outcome === "failed",
    });
  }
  for (const w of input.reworks) {
    out.push({
      at: w.createdAt,
      kind: "rework",
      title: `Rework: ${w.target.replace(/_/g, " ")}${w.ref ? ` ${w.ref}` : ""}`,
      detail: w.note || null,
      bad: false,
    });
  }
  for (const v of input.versions) {
    const fails = failingIds(v.qa);
    if (fails.length)
      out.push({
        at: v.createdAt,
        kind: "qa",
        title: `v${v.number}: ${fails.length} ${fails.length === 1 ? "check fails" : "checks fail"}`,
        detail: fails.join(", "),
        bad: true,
      });
    const rv = v.revisions;
    if (rv) {
      const parts = [
        rv.voiceTakes !== null ? `${rv.voiceTakes} voice takes` : null,
        rv.renders !== null ? `${rv.renders} renders` : null,
        rv.sessions !== null
          ? `${rv.sessions} ${rv.sessions === 1 ? "session" : "sessions"}`
          : null,
        rv.fixPasses !== null
          ? `${rv.fixPasses} fix ${rv.fixPasses === 1 ? "pass" : "passes"}`
          : null,
        rv.minutes !== null ? `${durationLabel(rv.minutes * 60)} in all` : null,
      ].filter(Boolean);
      out.push({
        at: v.createdAt,
        kind: "session",
        title: `v${v.number}, as the session counted it: ${parts.join(", ") || "no counts"}`,
        detail: rv.notes.length ? rv.notes.map((n) => `${n.stage}: ${n.reason}`).join(" · ") : null,
        bad: false,
      });
    }
  }
  if (input.slot && (input.slot.status === "skipped" || input.slot.status === "failed")) {
    out.push({
      at: input.slot.updatedAt,
      kind: "slot",
      title: input.slot.status === "skipped" ? "Routine slot skipped" : "Routine slot failed",
      detail: input.slot.message,
      bad: true,
    });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
