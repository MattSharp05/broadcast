import { NextResponse, type NextRequest } from "next/server";
import { dueReadings } from "@/lib/insights/readings";
import { errorResponse } from "../../factory/shared";
import { insightsRequest } from "../shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/insights/due: every snapshot without a reading, with its post, the video's recipe,
 * script, hook technique, structure and style, the snapshot's counts and rates, and the account's
 * medians at the same age.
 */
export async function GET(request: NextRequest) {
  const req = await insightsRequest(request);
  if (!req.ok) return req.response;
  try {
    return NextResponse.json(await dueReadings(req.db, req.workspaceId));
  } catch (err) {
    return errorResponse(err);
  }
}
