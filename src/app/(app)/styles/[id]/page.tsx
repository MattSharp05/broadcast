import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StyleDetail } from "@/features/styles/StyleDetail";
import { findStyle } from "@/lib/domain/styles-library";
import { LIBRARY_STYLES } from "@/lib/styles-library";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const style = findStyle(LIBRARY_STYLES, (await params).id);
  return { title: `${style?.name ?? "Style"} · Styles · Broadcast` };
}

/** One style's page: examples, how it's made, references, versions, issues, lessons (BC-62). */
export default async function StylePage({ params }: { params: Promise<{ id: string }> }) {
  const style = findStyle(LIBRARY_STYLES, (await params).id);
  if (!style) notFound();
  return <StyleDetail style={style} />;
}
