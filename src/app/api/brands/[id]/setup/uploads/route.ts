import { NextResponse, type NextRequest } from "next/server";
import { uploadUrls } from "@/lib/brands/setup";
import { apiError, errorResponse } from "../../../../factory/shared";
import { brandRequest } from "../../../shared";

export const dynamic = "force-dynamic";

/**
 * POST /api/brands/{id}/setup/uploads `{files: ["logo-1.svg", "palette-1.png"]}`: a signed upload
 * URL per file (PUT the bytes to it) and its path under brands/{id}/setup/, to name in options.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const req = await brandRequest(request, id, { body: true });
  if (!req.ok) return req.response;
  try {
    const res = await uploadUrls(req.ctx, id, req.body.files);
    if (!res.ok)
      return apiError(422, "invalid_files", "Some file names can't be used.", {
        issues: res.issues,
      });
    return NextResponse.json({ uploads: res.uploads }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
