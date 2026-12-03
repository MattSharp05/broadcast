import type { Metadata } from "next";
import { TrackingView } from "@/features/tracking/TrackingView";
import { nowFor } from "@/lib/clock";
import { createServerSupabase } from "@/lib/db/server";
import { loadTracking } from "@/lib/db/tracking";
import { currentWorkspace } from "@/lib/db/workspace";
import { followerDay } from "@/lib/domain/stats-schedule";
import { parseRange, rangeDays } from "@/lib/domain/tracking";
import { refreshVideos } from "./actions";

export const metadata: Metadata = {
  title: "Tracking · Broadcast",
};

/**
 * Tracking (ADR 0010): views and metrics for every video on every connected account, daily views
 * first. The range comes from the URL (?range=7d|28d|90d|365d); platform, account and routine filters
 * are applied in the browser. Opening the page fetches fresh numbers for accounts older than 15 min.
 */
export default async function TrackingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const range = parseRange(typeof params.range === "string" ? params.range : null);
  const workspace = await currentWorkspace();
  const timezone = workspace.timezone ?? "UTC";
  const now = nowFor(workspace);
  const today = followerDay(now, timezone);
  const days = rangeDays(range, today);
  const db = await createServerSupabase();
  const data = await loadTracking(db, workspace.id, days, timezone);
  return (
    <TrackingView
      data={data}
      range={range}
      days={days}
      initialAccount={typeof params.account === "string" ? params.account : "all"}
      initialPlatform={typeof params.platform === "string" ? params.platform : "all"}
      initialRoutine={typeof params.routine === "string" ? params.routine : "all"}
      timezone={timezone}
      refresh={refreshVideos}
    />
  );
}
