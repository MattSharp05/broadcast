import { type NextRequest } from "next/server";
import { parseUsageReport } from "@/lib/domain/factory/usage";
import { saveUsage } from "@/lib/factory/usage";
import { apiError, errorResponse, factoryRequest } from "../../shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/factory/{id}/usage: a session's Claude token totals per model, sent by the usage hook
 * in video-editor (docs/factory-api.md → Usage) → 204. Repeating it replaces the session's totals.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await factoryRequest(request, id, { body: true });
  if (!req.ok) return req.response;
  const report = parseUsageReport(req.value.body);
  if (!report.ok) return apiError(422, "bad_usage", report.error);
  try {
    await saveUsage(req.value.ctx, id, report.value);
    return new Response(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
