import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/db/admin";
import { authenticateBrandToken } from "@/lib/db/factory-auth";
import type { SetupCtx } from "@/lib/brands/setup";
import { apiError } from "../factory/shared";

/**
 * The brand set-up API (docs/factory-api.md → Brand set-up; ADR 0011). Auth is a brand's factory
 * token, minted when a set-up step fires its session; a video's, routine's or readings token is
 * refused, and a brand token is refused by every other API. Nothing here creates or changes an
 * account on a platform: it only saves options for Matthew to pick from.
 */
export async function brandRequest(
  request: NextRequest,
  brandId: string,
  opts: { body?: boolean } = {},
): Promise<
  { ok: true; ctx: SetupCtx; body: Record<string, unknown> } | { ok: false; response: NextResponse }
> {
  const admin = createAdminSupabase();
  const auth = await authenticateBrandToken(admin, request.headers.get("authorization"));
  if (!auth)
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "unauthorized",
          message: "Send Authorization: Bearer <the brand's set-up token>.",
        },
        { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
      ),
    };
  if (auth.brandId !== brandId)
    return {
      ok: false,
      response: apiError(403, "wrong_brand", "This token belongs to another brand."),
    };
  let body: Record<string, unknown> = {};
  if (opts.body) {
    const text = await request.text();
    if (text.length > 1024 * 1024)
      return { ok: false, response: apiError(413, "too_large", "The body is over 1 MB.") };
    try {
      const parsed: unknown = JSON.parse(text || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      return { ok: false, response: apiError(400, "bad_json", "The body must be a JSON object.") };
    }
  }
  return {
    ok: true,
    body,
    ctx: { db: admin, workspaceId: auth.workspaceId, appUrl: request.nextUrl.origin },
  };
}
