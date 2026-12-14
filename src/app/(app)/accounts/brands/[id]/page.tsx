import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandView } from "@/features/brands/BrandView";
import { getBrand } from "@/lib/db/brands";
import { createServerSupabase } from "@/lib/db/server";
import { currentWorkspace } from "@/lib/db/workspace";
import { setupView } from "@/lib/brands/setup";
import { createAdminSupabase } from "@/lib/db/admin";
import { saveBrandEdit } from "./actions";
import { loadSetup, pickSetupOption, redoSetupStep, startSetupAction } from "./setup-actions";

export const metadata: Metadata = { title: "Brand · Broadcast" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One brand: its kit, edited by hand (ADR 0011). The guided set-up fills the same parts. */
export default async function BrandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const workspace = await currentWorkspace();
  const db = await createServerSupabase();
  const brand = await getBrand(db, workspace.id, id);
  if (!brand) notFound();
  const [voices, accounts, setup] = await Promise.all([
    db.from("factory_voices").select("key, label, description, sample_url").order("sort"),
    db
      .from("social_accounts")
      .select("id, handle, platform")
      .eq("workspace_id", workspace.id)
      .eq("brand_id", id)
      .order("handle"),
    // Storage links are signed with the service role (the files are private).
    setupView(createAdminSupabase(), workspace.id, id),
  ]);
  if (voices.error) throw new Error(`Reading voices failed: ${voices.error.message}`);
  if (accounts.error) throw new Error(`Reading accounts failed: ${accounts.error.message}`);
  return (
    <BrandView
      brand={brand}
      voices={voices.data}
      accounts={accounts.data}
      setup={setup}
      setupActions={{
        start: startSetupAction,
        pick: pickSetupOption,
        redo: redoSetupStep,
        load: loadSetup,
      }}
      onSave={saveBrandEdit}
    />
  );
}
