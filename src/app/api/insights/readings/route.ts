import { NextResponse, type NextRequest } from "next/server";
import { parseReading } from "@/lib/domain/insights";
import { saveReading } from "@/lib/insights/readings";
import { apiError, errorResponse } from "../../factory/shared";
import { insightsRequest } from "../shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/insights/readings `{post_id, age, observed: [...], hypotheses: [...]}`: the reading of
 * one snapshot (≤ 6 lines each, ≤ 300 characters a line, no causal claims). Replaces an earlier
 * reading of the same snapshot. → 200 `{"status": "saved"}`; 422 with the problem; 404 when the
 * workspace has no such snapshot.
 */
export async function POST(request: NextRequest) {
  const req = await insightsRequest(request, { body: true });
  if (!req.ok) return req.response;
  const parsed = parseReading(req.body);
  if (!parsed.ok) return apiError(422, parsed.error, parsed.message);
  try {
    const saved = await saveReading(req.db, req.workspaceId, parsed.reading);
    if (!saved.ok) return apiError(404, "unknown_snapshot", saved.message);
    return NextResponse.json({ status: "saved" });
  } catch (err) {
    return errorResponse(err);
  }
}
