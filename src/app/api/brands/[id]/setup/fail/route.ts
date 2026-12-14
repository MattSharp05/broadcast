import { NextResponse, type NextRequest } from "next/server";
import { failStep } from "@/lib/brands/setup";
import { isSetupStep } from "@/lib/domain/brand-setup";
import { apiError, errorResponse } from "../../../../factory/shared";
import { brandRequest } from "../../../shared";

export const dynamic = "force-dynamic";

/** POST /api/brands/{id}/setup/fail `{step, message}`: the session gave up on the step. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await brandRequest(request, id, { body: true });
  if (!req.ok) return req.response;
  const step = req.body.step;
  if (!isSetupStep(step)) return apiError(422, "invalid_step", "Name the step that failed.");
  const message = typeof req.body.message === "string" ? req.body.message : "No reason given.";
  try {
    await failStep(req.ctx, id, step, message);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return errorResponse(err);
  }
}
