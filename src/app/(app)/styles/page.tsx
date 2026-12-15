import type { Metadata } from "next";
import { StylesView } from "@/features/styles/StylesView";
import { LIBRARY_STYLES } from "@/lib/styles-library";

export const metadata: Metadata = {
  title: "Styles · Broadcast",
};

/** The Styles tab: the library of video styles mirrored from video-editor (BC-62). */
export default function StylesPage() {
  return <StylesView library={LIBRARY_STYLES} />;
}
