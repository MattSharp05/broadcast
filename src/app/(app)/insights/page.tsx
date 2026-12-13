import type { Metadata } from "next";
import { InsightsView } from "@/features/insights/InsightsView";
import { createServerSupabase } from "@/lib/db/server";
import { currentWorkspace } from "@/lib/db/workspace";
import { isSnapshotAge } from "@/lib/domain/insights";
import { loadInsightRows } from "@/lib/insights/data";
import { lastReadingsRun } from "@/lib/insights/readings";
import { runReadingsAction } from "./actions";

export const metadata: Metadata = {
  title: "Insights · Broadcast",
};

/**
 * Insights (ADR 0012, Playbook ch 10): Broadcast's posts compared at the same age (24 h, 72 h, 7 d,
 * 28 d snapshots), rates with their denominators named, medians by hook technique, structure,
 * style and routine, and each video's readings. Tracking stays the overall studio view.
 */
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const age = isSnapshotAge(params.age) ? params.age : "24h";
  const workspace = await currentWorkspace();
  const db = await createServerSupabase();
  const [rows, lastRun] = await Promise.all([
    loadInsightRows(db, workspace.id),
    lastReadingsRun(db, workspace.id),
  ]);
  return (
    <InsightsView
      rows={rows}
      initialAge={age}
      lastRun={lastRun}
      timezone={workspace.timezone ?? "UTC"}
      runReadings={runReadingsAction}
    />
  );
}
