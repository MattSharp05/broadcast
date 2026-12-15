import type { Metadata } from "next";
import { VoicesView } from "@/features/voices/VoicesView";
import { VOICES_LIBRARY } from "@/lib/voices-library";

export const metadata: Metadata = {
  title: "Voices · Broadcast",
};

/** The Voices tab: the voice library mirrored from video-editor. `?voice=<key>` opens one. */
export default async function VoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ voice?: string }>;
}) {
  const { voice } = await searchParams;
  return <VoicesView library={VOICES_LIBRARY} initialOpen={voice} />;
}
