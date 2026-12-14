import { NextResponse, type NextRequest } from "next/server";
import { setupBrief } from "@/lib/brands/setup";
import { errorResponse } from "../../../../factory/shared";
import { brandRequest } from "../../../shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/brands/{id}/setup/brief: the brand's idea and kit so far, the step being run (with
 * Matthew's note on a redo), every earlier pick, the option shapes and the libraries.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await brandRequest(request, id);
  if (!req.ok) return req.response;
  try {
    return NextResponse.json(await setupBrief(req.ctx, id));
  } catch (err) {
    return errorResponse(err);
  }
}
