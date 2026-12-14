import type { Page } from "@playwright/test";
import { BRAND_IDS } from "@/lib/scenarios/brand-kits";
import { expect, test } from "./fixtures";

// BC-48: the brand page (ADR 0011): every part of the kit, edited by hand.

const section = (page: Page, name: string) => page.getByRole("region", { name });

test("a new brand starts with every part to do", async ({ page, loadScenario }) => {
  await loadScenario("brand-empty", { path: `/accounts/brands/${BRAND_IDS.empty}` });
  await expect(page.getByRole("heading", { level: 1, name: "Tiny Engines" })).toBeVisible();
  await expect(page.getByText("0 of 7")).toBeAttached(); // header stats hide on phones
  for (const part of ["Name and promise", "Palette", "Typefaces", "Voiceover", "Video rules"]) {
    await expect(section(page, part).getByText("To do", { exact: true })).toBeVisible();
  }
});

test("a palette colour under 4.5:1 on ink is refused next to its swatch", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("brand-empty", { path: `/accounts/brands/${BRAND_IDS.empty}` });
  const palette = section(page, "Palette");
  await palette.getByRole("textbox", { name: "ink colour" }).fill("#0e1726");
  await palette.getByRole("textbox", { name: "signal colour" }).fill("#1a2230");
  await expect(palette.getByText("1.1:1 on ink")).toBeVisible();
  await palette.getByRole("button", { name: "Save palette" }).click();
  await expect(
    palette.getByText(/^Signal has .+ on ink; it needs at least 4.5:1\.$/),
  ).toBeVisible();
  await page.reload();
  await expect(
    section(page, "Palette").getByRole("textbox", { name: "signal colour" }),
  ).toHaveValue("");
});

test("a saved voice stays picked and the kit version goes up", async ({ page, loadScenario }) => {
  await loadScenario("brand-empty", { path: `/accounts/brands/${BRAND_IDS.empty}` });
  await expect(page.getByText("v0")).toBeAttached(); // header stats hide on phones
  const voice = section(page, "Voiceover");
  await voice.getByRole("radio").first().check();
  await voice.getByRole("button", { name: "Save voice" }).click();
  await expect(voice.getByRole("status")).toHaveText("Saved.");
  await page.reload();
  await expect(section(page, "Voiceover").getByRole("radio").first()).toBeChecked();
  await expect(page.getByText("v1")).toBeAttached(); // header stats hide on phones
  await expect(section(page, "Voiceover").getByText("Done", { exact: true })).toBeVisible();
});

test("a filled kit shows its parts done and the measured contrast", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("brand-kit-ready", { path: `/accounts/brands/${BRAND_IDS.ready}` });
  await expect(page.getByRole("heading", { level: 1, name: "How It Works" })).toBeVisible();
  await expect(page.getByText("5 of 7")).toBeAttached(); // header stats hide on phones
  const palette = section(page, "Palette");
  await expect(palette.getByText("Done", { exact: true })).toBeVisible();
  await expect(palette.locator('[data-role="paper"]')).toContainText("17.9:1 on ink");
  await expect(section(page, "Typefaces").getByRole("combobox").first()).toHaveValue(
    "Space Grotesk",
  );
});
