import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as briefGet } from "@/app/api/brands/[id]/setup/brief/route";
import { POST as failPost } from "@/app/api/brands/[id]/setup/fail/route";
import { POST as optionsPost } from "@/app/api/brands/[id]/setup/options/route";
import { POST as uploadsPost } from "@/app/api/brands/[id]/setup/uploads/route";
import { GET as factoryBriefGet } from "@/app/api/factory/[id]/brief/route";
import { getSteps, pickOption, redoStep, startSetup } from "@/lib/brands/setup";
import { getBrand } from "@/lib/db/brands";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { brandReadiness } from "@/lib/domain/brand-kit";
import { SETUP_STEPS } from "@/lib/domain/brand-setup";
import { mintBrandToken, mintFactoryToken, mintInsightsToken } from "@/lib/factory/tokens";
import { stableUuid } from "@/lib/hash";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import { BRAND_IDS } from "@/lib/scenarios/brand-kits";
import { adminClient } from "./helpers";

// ADR 0011, BC-50: the guided brand set-up against the local stack. The Sandbox's fake runner
// posts options at once, so the whole set-up runs here without sessions; the session API is
// called with a brand token as a session would.

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const ctx = { db: admin, workspaceId: SANDBOX };
const BRAND = BRAND_IDS.empty;

async function load(name: string) {
  const s = getScenario(name);
  if (!s) throw new Error(name);
  await loadScenario(admin, s, { fixedNow: new Date("2026-12-14T10:00:00Z") });
}

function call<P>(
  handler: (r: NextRequest, c: { params: Promise<P> }) => Promise<Response>,
  params: P,
  token: string | null,
  body?: unknown,
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return handler(
    new NextRequest("http://localhost/api/x", {
      method: body === undefined ? "GET" : "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve(params) },
  );
}

async function step(name: string) {
  const s = (await getSteps(admin, SANDBOX, BRAND)).find((x) => x.step === name);
  if (!s) throw new Error(`no ${name} step`);
  return s;
}

const PALETTE = {
  ink: "#0e1726",
  paper: "#ffffff",
  muted: "#9aa4b2",
  signal: "#ffb020",
  second: "#2ec4b6",
  problem: "#ff5a5f",
};

describe("brand set-up", () => {
  beforeEach(() => load("brand-empty"));

  it("starts with the name step's options; a pick writes the name and starts the palette", async () => {
    await expect(startSetup(ctx, BRAND, "  ")).rejects.toThrow(/brand idea/);
    expect(await startSetup(ctx, BRAND, "Small machines, explained. Daily.")).toEqual({
      kind: "fake",
    });
    const name = await step("name");
    expect(name.status).toBe("waiting");
    expect(name.attempt).toBe(1);
    expect(name.options.length).toBeGreaterThanOrEqual(2);
    expect(await pickOption(ctx, BRAND, "name", 1)).toEqual({ kind: "fake" });
    const brand = await getBrand(admin, SANDBOX, BRAND);
    expect(brand?.idea).toBe("Small machines, explained. Daily.");
    expect(brand?.name).toBe("Tiny Engines Explained");
    expect(brand?.promise).toBe("One mechanism, explained in a minute");
    expect((await step("name")).status).toBe("approved");
    expect((await step("palette")).status).toBe("waiting");
    await expect(pickOption(ctx, BRAND, "name", 0)).rejects.toThrow(/changed/);
  });

  it("a note and redo runs the same step again with attempt + 1", async () => {
    await startSetup(ctx, BRAND, "Small machines, explained.");
    await redoStep(ctx, BRAND, "name", "Shorter names, please");
    const name = await step("name");
    expect(name.attempt).toBe(2);
    expect(name.note).toBe("Shorter names, please");
    expect(name.status).toBe("waiting");
  });

  it("runs all seven steps to a ready brand", async () => {
    await startSetup(ctx, BRAND, "Small machines, explained.");
    for (const s of SETUP_STEPS) {
      expect((await step(s)).status).toBe("waiting");
      await pickOption(ctx, BRAND, s, 0);
    }
    const brand = await getBrand(admin, SANDBOX, BRAND);
    if (!brand) throw new Error("brand gone");
    const logos = await admin
      .from("brand_assets")
      .select("storage_path")
      .eq("brand_id", BRAND)
      .eq("chosen", true);
    expect(logos.data).toHaveLength(1);
    const r = brandReadiness({ ...brand, hasLogo: (logos.data?.length ?? 0) > 0 });
    expect(r.missing).toEqual([]);
    expect(r.ready).toBe(true);
    expect((await getSteps(admin, SANDBOX, BRAND)).every((s) => s.status === "approved")).toBe(
      true,
    );
  });
});

describe("brand set-up API", () => {
  beforeEach(async () => {
    await load("brand-empty");
    // A session's step: running, no options yet (as if fired outside the Sandbox).
    await admin.from("brands").update({ idea: "Small machines." }).eq("id", BRAND);
    await admin.from("brand_setup_steps").insert(
      SETUP_STEPS.map((s) => ({
        workspace_id: SANDBOX,
        brand_id: BRAND,
        step: s,
        status:
          s === "name"
            ? ("approved" as const)
            : s === "palette"
              ? ("running" as const)
              : ("pending" as const),
        attempt: s === "palette" ? 1 : 0,
      })),
    );
  });

  it("refuses other tokens, and a brand token elsewhere", async () => {
    expect((await call(briefGet, { id: BRAND }, null)).status).toBe(401);
    const p = await admin
      .from("productions")
      .insert({ workspace_id: SANDBOX, idea: "x" })
      .select("id")
      .single();
    const video = await mintFactoryToken(ctx, p.data?.id ?? "");
    expect((await call(briefGet, { id: BRAND }, video)).status).toBe(401);
    const readings = await mintInsightsToken(ctx);
    expect((await call(briefGet, { id: BRAND }, readings)).status).toBe(401);
    const token = await mintBrandToken(ctx, BRAND);
    expect((await call(briefGet, { id: BRAND_IDS.ready }, token)).status).toBe(403);
    expect((await call(factoryBriefGet, { id: p.data?.id ?? "" }, token)).status).toBe(401);
  });

  it("serves the brief and refuses a failing palette with every issue, saving nothing", async () => {
    const token = await mintBrandToken(ctx, BRAND);
    const brief = await call(briefGet, { id: BRAND }, token);
    expect(brief.status).toBe(200);
    const b = (await brief.json()) as {
      step: { step: string; attempt: number } | null;
      libraries: { typefaces: string[]; voices: unknown[] };
    };
    expect(b.step).toMatchObject({ step: "palette", attempt: 1 });
    expect(b.libraries.typefaces).toContain("Space Grotesk");

    const bad = await call(optionsPost, { id: BRAND }, token, {
      step: "palette",
      options: [
        { palette: { ...PALETTE, signal: "#1a2230" } },
        { palette: { ...PALETTE, muted: "x" } },
      ],
    });
    expect(bad.status).toBe(422);
    const issues = ((await bad.json()) as { issues: { field: string }[] }).issues.map(
      (i) => i.field,
    );
    expect(issues).toEqual(
      expect.arrayContaining(["options.0.palette.signal", "options.1.palette.muted"]),
    );
    expect((await step("palette")).status).toBe("running");

    const wrongStep = await call(optionsPost, { id: BRAND }, token, {
      step: "type",
      options: [],
    });
    expect(wrongStep.status).toBe(409);

    const good = await call(optionsPost, { id: BRAND }, token, {
      step: "palette",
      options: [
        { palette: PALETTE, why: "Night ink" },
        { palette: { ...PALETTE, signal: "#ffd166" } },
      ],
    });
    expect(good.status).toBe(201);
    expect((await step("palette")).status).toBe("waiting");
  });

  it("hands out upload URLs under the brand's folder and needs the files before options", async () => {
    await admin
      .from("brand_setup_steps")
      .update({ status: "approved" })
      .eq("brand_id", BRAND)
      .in("step", ["palette", "type"]);
    await admin
      .from("brand_setup_steps")
      .update({ status: "running" })
      .eq("brand_id", BRAND)
      .eq("step", "logo");
    // Storage isn't reset with the Sandbox: start without these files.
    await admin.storage
      .from("brands")
      .remove([`brands/${BRAND}/setup/logo-a.svg`, `brands/${BRAND}/setup/logo-b.svg`]);
    const token = await mintBrandToken(ctx, BRAND);
    const badName = await call(uploadsPost, { id: BRAND }, token, { files: ["../x.svg"] });
    expect(badName.status).toBe(422);
    const res = await call(uploadsPost, { id: BRAND }, token, {
      files: ["logo-a.svg", "logo-b.svg"],
    });
    expect(res.status).toBe(201);
    const { uploads } = (await res.json()) as { uploads: { path: string; upload_url: string }[] };
    expect(uploads.map((u) => u.path)).toEqual([
      `brands/${BRAND}/setup/logo-a.svg`,
      `brands/${BRAND}/setup/logo-b.svg`,
    ]);
    const options = uploads.map((u) => ({ logo: u.path }));
    const missing = await call(optionsPost, { id: BRAND }, token, { step: "logo", options });
    expect(missing.status).toBe(422);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
    for (const u of uploads) {
      const put = await fetch(u.upload_url, {
        method: "PUT",
        headers: { "content-type": "image/svg+xml" },
        body: svg,
      });
      expect(put.ok).toBe(true);
    }
    const ok = await call(optionsPost, { id: BRAND }, token, { step: "logo", options });
    expect(ok.status).toBe(201);
    await pickOption(ctx, BRAND, "logo", 1);
    const chosen = await admin
      .from("brand_assets")
      .select("storage_path, kind, format")
      .eq("brand_id", BRAND)
      .eq("chosen", true);
    expect(chosen.data).toEqual([
      { storage_path: `brands/${BRAND}/setup/logo-b.svg`, kind: "logo", format: "svg" },
    ]);
  });

  it("a session can give up on its step", async () => {
    const token = await mintBrandToken(ctx, BRAND);
    const res = await call(failPost, { id: BRAND }, token, {
      step: "palette",
      message: "Couldn't render the previews.",
    });
    expect(res.status).toBe(204);
    const p = await step("palette");
    expect(p.status).toBe("failed");
    expect(p.message).toBe("Couldn't render the previews.");
  });

  it("a brand token can't be minted for a brand in another workspace", async () => {
    const other = stableUuid("brand-setup", "nope");
    await expect(mintBrandToken(ctx, other)).rejects.toThrow();
  });
});
