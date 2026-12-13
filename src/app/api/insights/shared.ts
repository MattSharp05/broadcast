import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabase } from "@/lib/db/admin";
import type { Db } from "@/lib/db/factory";
import { authenticateInsightsToken } from "@/lib/db/factory-auth";
import { apiError } from "../factory/shared";

/**
 * The Insights readings API (docs/factory-api.md → Insights readings). Auth is the insights-scoped
 * factory token minted for the daily readings session; a video's or a routine's token is refused.
 * Nothing here posts or queues anything: it only reads numbers and saves readings.
 */
export async function insightsRequest(
  request: NextRequest,
  opts: { body?: boolean } = {},
): Promise<
  { ok: true; db: Db; workspaceId: string; body: unknown } | { ok: false; response: NextResponse }
> {
  const admin = createAdminSupabase();
  const auth = await authenticateInsightsToken(admin, request.headers.get("authorization"));
  if (!auth)
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "unauthorized",
          message: "Send Authorization: Bearer <the readings session's token>.",
        },
        { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
      ),
    };
  let body: unknown = null;
  if (opts.body) {
    const text = await request.text();
    if (text.length > 64 * 1024)
      return { ok: false, response: apiError(413, "too_large", "A reading is over 64 KB.") };
    try {
      body = JSON.parse(text || "null");
    } catch {
      return { ok: false, response: apiError(400, "bad_json", "The body must be a JSON object.") };
    }
  }
  return { ok: true, db: admin, workspaceId: auth.workspaceId, body };
}
