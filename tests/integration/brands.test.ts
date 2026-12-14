import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getBrand, saveBrand } from "@/lib/db/brands";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import {
  ALLOWED_EMAIL,
  OTHER_EMAIL,
  adminClient,
  setAllowedEmail,
  signedInClient,
  type Db,
} from "./helpers";

// BC-47: brand kits (ADR 0011) as the signed-in user (RLS applies).

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-12-13T12:00:00Z");

let owner: Db;
let stranger: Db;
let brandId: string;

beforeAll(async () => {
  await setAllowedEmail(ALLOWED_EMAIL);
  owner = await signedInClient(ALLOWED_EMAIL);
  stranger = await signedInClient(OTHER_EMAIL);
});

afterAll(async () => {
  await setAllowedEmail(null);
});

beforeEach(async () => {
  const busy = getScenario("canvas-busy");
  if (!busy) throw new Error("missing canvas-busy");
  await loadScenario(admin, busy, { fixedNow: NOW });
  const res = await admin
    .from("brands")
    .select("id")
    .eq("workspace_id", SANDBOX)
    .eq("name", "Coding Journey")
    .single();
  if (res.error) throw res.error;
  brandId = res.data.id;
});

describe("brand kits", () => {
  it("starts existing brands with an empty kit at version 0", async () => {
    const brand = await getBrand(owner, SANDBOX, brandId);
    expect(brand).toMatchObject({ idea: "", promise: "", kit: {}, kitVersion: 0, voiceKey: null });
  });

  it("saves a kit and a voice, bumping the version once per save", async () => {
    const voice = await admin.from("factory_voices").select("key").limit(1).single();
    if (voice.error) throw voice.error;
    const first = await saveBrand(owner, SANDBOX, brandId, {
      promise: "Learning to code, one app at a time",
      kit: { palette: { ink: "#0E1726", paper: "#ffffff" } },
    });
    expect(first).toMatchObject({
      ok: true,
      brand: { kitVersion: 1, kit: { palette: { ink: "#0e1726", paper: "#ffffff" } } },
    });
    const second = await saveBrand(owner, SANDBOX, brandId, { voiceKey: voice.data.key });
    expect(second).toMatchObject({ ok: true, brand: { kitVersion: 2, voiceKey: voice.data.key } });
    // A promise alone doesn't change the kit's version.
    const third = await saveBrand(owner, SANDBOX, brandId, { promise: "Shipping apps in public" });
    expect(third).toMatchObject({ ok: true, brand: { kitVersion: 2 } });
  });

  it("refuses a kit with issues and writes nothing", async () => {
    const res = await saveBrand(owner, SANDBOX, brandId, {
      kit: { palette: { ink: "#0e1726", signal: "#1a2230" } },
    });
    expect(res.ok).toBe(false);
    expect(res).toMatchObject({ issues: [{ field: "palette.signal" }] });
    expect((await getBrand(owner, SANDBOX, brandId))?.kitVersion).toBe(0);
  });

  it("keeps both parts when two are saved at the same time", async () => {
    const [a, b] = await Promise.all([
      saveBrand(owner, SANDBOX, brandId, { kitParts: { palette: { ink: "#0e1726" } } }),
      saveBrand(owner, SANDBOX, brandId, { kitParts: { signature: "Ends on the dot" } }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    const brand = await getBrand(owner, SANDBOX, brandId);
    expect(brand?.kit).toEqual({ palette: { ink: "#0e1726" }, signature: "Ends on the dot" });
    expect(brand?.kitVersion).toBe(2);
  });

  it("refuses an unknown voice (foreign key)", async () => {
    await expect(saveBrand(owner, SANDBOX, brandId, { voiceKey: "no-such-voice" })).rejects.toThrow(
      /Saving the brand failed/,
    );
  });

  it("keeps brand assets to the allowed user and deletes them with the brand", async () => {
    const insert = await owner.from("brand_assets").insert({
      workspace_id: SANDBOX,
      brand_id: brandId,
      kind: "logo",
      format: "svg",
      storage_path: `brands/${brandId}/logo-1.svg`,
    });
    expect(insert.error).toBeNull();
    const seen = await stranger.from("brand_assets").select("id").eq("brand_id", brandId);
    expect(seen.data ?? []).toEqual([]);

    const badPath = await owner.from("brand_assets").insert({
      workspace_id: SANDBOX,
      brand_id: brandId,
      kind: "logo",
      format: "png",
      storage_path: "elsewhere/logo.png",
    });
    expect(badPath.error).not.toBeNull();

    const otherBrand = await owner.from("brand_assets").insert({
      workspace_id: SANDBOX,
      brand_id: brandId,
      kind: "logo",
      format: "png",
      storage_path: "brands/00000000-0000-4000-8000-0000000000ff/logo.png",
    });
    expect(otherBrand.error).not.toBeNull();

    await admin.from("brands").delete().eq("id", brandId);
    const left = await admin.from("brand_assets").select("id").eq("brand_id", brandId);
    expect(left.data).toEqual([]);
  });
});
