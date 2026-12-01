import type { NextRequest } from "next/server";
import { finishChannelConnect } from "../../channel-flow";

export const dynamic = "force-dynamic";

/** Where the Google (YouTube) consent screen sends the browser back (ADR 0010). */
export function GET(request: NextRequest) {
  return finishChannelConnect(request, "youtube");
}
