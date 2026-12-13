import "server-only";
import { nowFor } from "@/lib/clock";
import { revisionShare, type VideoCost } from "@/lib/domain/costs";
import { spendOf } from "@/lib/domain/factory/budget";
import {
  groupQa,
  revisionLog,
  storedReport,
  summarizeQa,
  type LogEntry,
  type QaGroup,
  type QaSummary,
  type RunKind,
  type RunOutcome,
  type SessionRevisions,
  type VisualScore,
} from "@/lib/domain/factory/reports";
import { NO_TOKENS, addTotals, type TokenTotals } from "@/lib/domain/factory/usage";
import { whenLabel } from "@/lib/domain/format";
import { parseReview, SLOT_STATUS_LABELS, type SelfReview } from "@/lib/domain/routines";
import { signedUrlFor } from "@/lib/factory/assets";
import { createAdminSupabase } from "./admin";
import { fail } from "./factory";
import { createServerSupabase } from "./server";
import { VIDEOS_BUCKET } from "./videos";
import { currentWorkspace } from "./workspace";

/**
 * A video's reports page (BC-61, playbook Ch 6 and 8): per version what its checks found, the
 * visual rubric and the session's own review, the review stills and contact sheet, the revision
 * log (what the session counted plus every run, redo, rework, retry and QA fail Broadcast saw),
 * and what the video cost. Reads as the signed-in user (RLS); stills are signed for a short while.
 */

/** Stills and contact sheets are signed for this long (the page is looked at, not kept open). */
const SIGN_TTL_S = 30 * 60;

export interface ReportStill {
  url: string | null;
  tS: number | null;
  caption: string;
}

export interface VersionReportView {
  id: string;
  number: number;
  madeBy: string;
  intent: string;
  when: string;
  gitSha: string;
  qa: QaGroup[] | null;
  summary: QaSummary | null;
  visualScore: VisualScore | null;
  selfReview: SelfReview | null;
  stills: ReportStill[];
  contactSheetUrl: string | null;
  revisions: SessionRevisions | null;
}

export interface ReportLogEntry extends LogEntry {
  when: string;
}

export interface ReportsData {
  video: {
    id: string;
    title: string;
    status: string;
    handle: string | null;
    routine: { id: string; name: string } | null;
    /** The routine slot's state and message ("Skipped: …"), if a routine made it. */
    slot: { status: string; label: string; message: string | null } | null;
    posted: boolean;
  };
  versions: VersionReportView[];
  log: ReportLogEntry[];
  cost: {
    tokens: TokenTotals | null;
    spendUsd: number;
    renderAttempts: number;
    fixSeconds: number;
    totalSeconds: number;
    revisionShare: number | null;
  };
}

type Db = Awaited<ReturnType<typeof createServerSupabase>>;

export async function loadReports(productionId: string): Promise<ReportsData | null> {
  const db: Db = await createServerSupabase();
  const workspace = await currentWorkspace();
  const ws = workspace.id;
  const now = nowFor(workspace);
  const timezone = workspace.timezone ?? "UTC";
  const production = await db
    .from("productions")
    .select("id, title, idea, status, account_id, routine_id, post_id")
    .eq("workspace_id", ws)
    .eq("id", productionId)
    .maybeSingle();
  if (production.error) fail("reading the video", production.error);
  const p = production.data;
  if (!p) return null;

  const [versions, runs, reworks, slot, usage, jobs, account, routine] = await Promise.all([
    db
      .from("production_versions")
      .select("*")
      .eq("workspace_id", ws)
      .eq("production_id", p.id)
      .order("number", { ascending: false }),
    db
      .from("production_step_runs")
      .select("step, kind, reason, outcome, started_at, finished_at")
      .eq("workspace_id", ws)
      .eq("production_id", p.id)
      .order("started_at"),
    db
      .from("production_reworks")
      .select("target, ref, note, status, created_at")
      .eq("workspace_id", ws)
      .eq("production_id", p.id),
    db
      .from("routine_slots")
      .select("status, message, updated_at")
      .eq("workspace_id", ws)
      .eq("production_id", p.id)
      .maybeSingle(),
    db
      .from("factory_usage")
      .select("input_tokens, output_tokens, cache_read_tokens, cache_write_tokens")
      .eq("workspace_id", ws)
      .eq("production_id", p.id),
    db
      .from("gen_jobs")
      .select("status, quote_usd, cost_usd")
      .eq("workspace_id", ws)
      .eq("production_id", p.id),
    p.account_id
      ? db
          .from("social_accounts")
          .select("handle")
          .eq("workspace_id", ws)
          .eq("id", p.account_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    p.routine_id
      ? db
          .from("routines")
          .select("id, name")
          .eq("workspace_id", ws)
          .eq("id", p.routine_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const r of [versions, runs, reworks, slot, usage, jobs, account, routine])
    if (r.error) fail("reading the reports", r.error);

  const admin = createAdminSupabase();
  const sign = async (value: string | null | undefined): Promise<string | null> => {
    if (!value) return null;
    if (value.startsWith("storage:")) {
      const url = await signedUrlFor(admin, value, ws, SIGN_TTL_S);
      return url.startsWith("storage:") ? null : url;
    }
    if (value.startsWith(`${ws}/`)) {
      const { data } = await admin.storage.from(VIDEOS_BUCKET).createSignedUrl(value, SIGN_TTL_S);
      return data?.signedUrl ?? null;
    }
    return value.startsWith("/") || value.startsWith("https://") ? value : null;
  };

  const vRows = versions.data ?? [];
  const reports = vRows.map((v) => ({ row: v, report: storedReport(v) }));
  const runFacts = (runs.data ?? []).map((r) => ({
    step: r.step,
    kind: r.kind as RunKind,
    reason: r.reason,
    outcome: r.outcome as RunOutcome,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  }));
  const log = revisionLog({
    runs: runFacts,
    reworks: (reworks.data ?? []).map((w) => ({
      target: w.target,
      ref: w.ref,
      note: w.note,
      status: w.status,
      createdAt: w.created_at,
    })),
    versions: reports.map(({ row, report }) => ({
      number: row.number,
      madeBy: row.made_by,
      createdAt: row.created_at,
      qa: report.qa,
      revisions: report.revisions,
    })),
    slot: slot.data
      ? { status: slot.data.status, message: slot.data.message, updatedAt: slot.data.updated_at }
      : null,
  });

  const seconds = (fix: boolean) =>
    runFacts.reduce((sum, r) => {
      if (!r.finishedAt || (fix && r.kind === "first")) return sum;
      return sum + Math.max(0, (Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000);
    }, 0);
  const usageRows = usage.data ?? [];
  const cost: VideoCost = {
    spendUsd: spendOf(jobs.data ?? []),
    renderAttempts: Math.max(
      vRows.length,
      runFacts.filter((r) => r.step === "render" || r.step === "revise").length,
    ),
    fixSeconds: seconds(true),
    totalSeconds: seconds(false),
  };

  return {
    video: {
      id: p.id,
      title: p.title || p.idea || "Untitled video",
      status: p.status,
      handle: account.data?.handle ?? null,
      routine: routine.data ? { id: routine.data.id, name: routine.data.name } : null,
      slot: slot.data
        ? {
            status: slot.data.status,
            label:
              (SLOT_STATUS_LABELS as Partial<Record<string, string>>)[slot.data.status] ??
              slot.data.status,
            message: slot.data.message,
          }
        : null,
      posted: p.post_id !== null,
    },
    versions: await Promise.all(
      reports.map(async ({ row, report }) => ({
        id: row.id,
        number: row.number,
        madeBy: row.made_by,
        intent: row.intent,
        when: whenLabel(new Date(row.created_at), now, timezone),
        gitSha: row.git_sha,
        qa: report.qa ? groupQa(report.qa) : null,
        summary: report.qa ? summarizeQa(report.qa) : null,
        visualScore: report.visualScore,
        selfReview: parseReview(row.self_review),
        stills: await Promise.all(
          report.stills.map(async (s) => ({
            url: await sign(s.url),
            tS: s.tS,
            caption: s.caption,
          })),
        ),
        contactSheetUrl: await sign(report.contactSheet),
        revisions: report.revisions,
      })),
    ),
    log: log.map((e) => ({ ...e, when: whenLabel(new Date(e.at), now, timezone) })),
    cost: {
      tokens: usageRows.length
        ? usageRows.reduce(
            (t, u) =>
              addTotals(t, {
                input: u.input_tokens,
                output: u.output_tokens,
                cacheRead: u.cache_read_tokens,
                cacheWrite: u.cache_write_tokens,
              }),
            NO_TOKENS,
          )
        : null,
      ...cost,
      revisionShare: revisionShare(cost),
    },
  };
}
