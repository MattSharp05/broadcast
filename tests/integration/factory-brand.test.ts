import { beforeEach, describe, expect, it } from "vitest";
import { saveBrand } from "@/lib/db/brands";
import { getProduction } from "@/lib/db/factory";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { buildBrief } from "@/lib/factory/brief";
import {
  approveStep,
  createProduction,
  startProduction,
  type EngineContext,
} from "@/lib/factory/engine";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import { adminClient, askFirst } from "./helpers";

// BC-49: factory videos follow their account's brand (ADR 0011).

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-12-14T10:00:00Z");
const ctx: EngineContext = { db: admin, workspaceId: SANDBOX, now: NOW };

const KIT = {
  typefaces: { headline: "Space Grotesk", body: "Inter" },
  never: ["No pie charts"],
};

let accountId: string;
let brandId: string;

beforeEach(async () => {
  const scenario = getScenario("factory-new");
  if (!scenario) throw new Error("no scenario factory-new");
  await loadScenario(admin, scenario, { fixedNow: NOW });
  await askFirst(admin, SANDBOX);
  const acc = await admin
    .from("social_accounts")
    .select("id, brand_id")
    .eq("workspace_id", SANDBOX)
    .limit(1)
    .single();
  if (acc.error) throw acc.error;
  accountId = acc.data.id;
  brandId = acc.data.brand_id;
});

describe("factory videos and the brand", () => {
  it("leaves videos as before while the brand has no kit", async () => {
    const id = await createProduction(ctx, { idea: "Why ice floats", accountId });
    expect((await getProduction(admin, SANDBOX, id)).voice_key).toBeNull();
    const brief = await buildBrief(ctx, id);
    expect(brief.video.brand).toBeNull();
  });

  it("defaults to the brand voice, sends the kit in the brief and snapshots it in the recipe", async () => {
    const saved = await saveBrand(admin, SANDBOX, brandId, {
      promise: "One mechanism a minute",
      kit: KIT,
      voiceKey: "design-m2",
    });
    expect(saved.ok).toBe(true);

    const id = await createProduction(ctx, { idea: "How the moon causes tides", accountId });
    expect((await getProduction(admin, SANDBOX, id)).voice_key).toBe("design-m2");

    const brief = await buildBrief(ctx, id);
    expect(brief.video.brand).toMatchObject({
      id: brandId,
      promise: "One mechanism a minute",
      kit: KIT,
      kit_version: 1,
      voice: "design-m2",
    });

    await admin
      .from("productions")
      .update({ style: "realistic-3d", music_key: "floating-cities" })
      .eq("id", id);
    await startProduction(ctx, id);
    for (const step of ["idea", "script", "style", "visuals", "render"] as const) {
      await approveStep(ctx, id, step);
    }
    const p = await getProduction(admin, SANDBOX, id);
    const media = await admin
      .from("media_assets")
      .select("recipe")
      .eq("id", p.media_id ?? "")
      .single();
    if (media.error) throw media.error;
    expect(media.data.recipe).toMatchObject({ brand: { id: brandId, kit_version: 1, kit: KIT } });

    // Editing the brand afterwards doesn't change what the delivered video says it followed.
    await saveBrand(admin, SANDBOX, brandId, { kit: { ...KIT, never: [] } });
    const again = await admin
      .from("media_assets")
      .select("recipe")
      .eq("id", p.media_id ?? "")
      .single();
    expect(again.data?.recipe).toMatchObject({ brand: { kit_version: 1, kit: KIT } });
  });
});
