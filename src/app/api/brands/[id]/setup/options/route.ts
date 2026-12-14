import { NextResponse, type NextRequest } from "next/server";
import { saveOptions } from "@/lib/brands/setup";
import { isSetupStep } from "@/lib/domain/brand-setup";
import { apiError, errorResponse } from "../../../../factory/shared";
import { brandRequest } from "../../../shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/brands/{id}/setup/options `{step, options: [...]}`: 2–5 options for the running step.
 * Each is checked against the kit schema; 422 lists every issue and nothing is saved.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await brandRequest(request, id, { body: true });
  if (!req.ok) return req.response;
  const step = req.body.step;
  if (!isSetupStep(step))
    return apiError(
      422,
      "invalid_options",
      "step must be one of name, palette, type, logo, voice, rules, profiles.",
      { issues: [{ field: "step", message: "Unknown step." }] },
    );
  try {
    const res = await saveOptions(req.ctx, id, step, req.body.options);
    if (!res.ok)
      return apiError(422, "invalid_options", "Some options don't fit the brand kit.", {
        issues: res.issues,
      });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
