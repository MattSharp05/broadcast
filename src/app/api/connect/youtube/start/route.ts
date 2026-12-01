import type { NextRequest } from "next/server";
import { startChannelConnect } from "../../channel-flow";

export const dynamic = "force-dynamic";

/** Links a YouTube channel to a Broadcast account, or reconnects one (ADR 0010). */
export function GET(request: NextRequest) {
  return startChannelConnect(request, "youtube");
}
