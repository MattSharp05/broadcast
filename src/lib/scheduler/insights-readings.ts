import "server-only";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { runReadings } from "@/lib/insights/readings";
import type { Step, StepSummary, TickContext } from "./types";

/**
 * The tick's Insights readings step (ADR 0012): for each workspace, once a day (real time) and only
 * when snapshots wait for a reading, fire one readings session (the Sandbox's fake runner writes
 * canned readings instead). Runs after the video sync, which captures the snapshots.
 */
export const insightsReadings: Step = {
  name: "insightsReadings",
  async run(ctx: TickContext): Promise<StepSummary> {
    const summary: StepSummary = { fired: 0, fake: 0, manual: 0, failed: 0 };
    const workspaces = ctx.workspaceIds ?? Object.values(WORKSPACE_IDS);
    for (const ws of workspaces) {
      if (ctx.realNow().getTime() > ctx.deadline) break;
      const run = await runReadings(ctx.db, ws, { realNow: ctx.realNow() });
      if (run.kind === "session") summary.fired = Number(summary.fired) + 1;
      else if (run.kind === "fake") summary.fake = Number(summary.fake) + 1;
      else if (run.kind === "manual") summary.manual = Number(summary.manual) + 1;
      else if (run.kind === "error") summary.failed = Number(summary.failed) + 1;
    }
    return summary;
  },
};
