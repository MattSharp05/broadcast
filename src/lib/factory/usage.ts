import "server-only";
import type { UsageReport } from "@/lib/domain/factory/usage";
import type { EngineContext } from "./engine";

/**
 * Stores a session's token totals for a video (ADR 0010 → Tokens). A report is the session's
 * running total, so it replaces whatever that session reported before.
 */
export async function saveUsage(
  ctx: EngineContext,
  productionId: string,
  report: UsageReport,
): Promise<void> {
  const { error } = await ctx.db.from("factory_usage").upsert(
    report.models.map((m) => ({
      workspace_id: ctx.workspaceId,
      production_id: productionId,
      session_id: report.sessionId,
      model: m.model,
      step: report.step,
      input_tokens: m.inputTokens,
      output_tokens: m.outputTokens,
      cache_read_tokens: m.cacheReadTokens,
      cache_write_tokens: m.cacheWriteTokens,
    })),
    { onConflict: "production_id,session_id,model" },
  );
  if (error) throw new Error(`Saving token usage failed: ${error.message}`);
  // A model the session no longer reports (it never shrinks in practice): drop the stale row.
  const models = report.models.map((m) => `"${m.model.replaceAll('"', '\\"')}"`).join(",");
  const stale = await ctx.db
    .from("factory_usage")
    .delete()
    .eq("workspace_id", ctx.workspaceId)
    .eq("production_id", productionId)
    .eq("session_id", report.sessionId)
    .not("model", "in", `(${models})`);
  if (stale.error) throw new Error(`Saving token usage failed: ${stale.error.message}`);
}
