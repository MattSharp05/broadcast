import "server-only";
import { fail } from "@/lib/db/factory";
import type { RunKind, RunOutcome } from "@/lib/domain/factory/reports";
import type { EngineContext } from "./engine";

/**
 * Step runs (migration 0040): one row per run of a step, timed, so the reports page can list
 * every attempt and Tracking can tell time on fixes (redo and revise runs) from the rest.
 * Service-role client; every query is scoped by the workspace id. Best effort for the timing:
 * a run that never hears back stays open and doesn't count.
 */

/** Closes the step's open runs (a new run, a checkpoint or a failure ends them). */
export async function finishRuns(
  ctx: EngineContext,
  productionId: string,
  step: string,
  outcome: Exclude<RunOutcome, "running">,
): Promise<void> {
  const { data, error } = await ctx.db
    .from("production_step_runs")
    .select("id, started_at")
    .eq("workspace_id", ctx.workspaceId)
    .eq("production_id", productionId)
    .eq("step", step)
    .eq("outcome", "running");
  if (error) fail("reading the step's runs", error);
  for (const r of data) {
    // The Sandbox clock can sit before a run's start: never finish before it began.
    const end = Math.max(ctx.now.getTime(), Date.parse(r.started_at));
    const { error: e } = await ctx.db
      .from("production_step_runs")
      .update({ outcome, finished_at: new Date(end).toISOString() })
      .eq("workspace_id", ctx.workspaceId)
      .eq("id", r.id);
    if (e) fail("finishing the step's run", e);
  }
}

/** Starts a run of the step; an earlier run still open is closed as failed first. */
export async function startRun(
  ctx: EngineContext,
  productionId: string,
  step: string,
  kind: RunKind,
  reason: string | null,
): Promise<void> {
  await finishRuns(ctx, productionId, step, "failed");
  const { error } = await ctx.db.from("production_step_runs").insert({
    workspace_id: ctx.workspaceId,
    production_id: productionId,
    step,
    kind,
    reason: reason ? reason.slice(0, 500) : null,
    started_at: ctx.now.toISOString(),
  });
  if (error) fail("saving the step's run", error);
}
