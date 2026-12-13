import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportsView } from "@/features/factory/reports/ReportsView";
import { loadReports } from "@/lib/db/reports-page";

export const metadata: Metadata = {
  title: "Reports · Content Factory · Broadcast",
};

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A video's reports: checks per version, review stills, revision log, cost (BC-61). */
export default async function ReportsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await loadReports(id);
  if (!data) notFound();
  return <ReportsView data={data} />;
}
