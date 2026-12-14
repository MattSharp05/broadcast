import type { Page } from "@playwright/test";
import { SETUP_BRAND_ID } from "@/lib/scenarios/brand-setup";
import { expect, test } from "./fixtures";

// BC-50: the guided brand set-up (ADR 0011). In the Sandbox the fake runner posts options at once.

const PATH = `/accounts/brands/${SETUP_BRAND_ID}`;
const panel = (page: Page) => page.getByRole("region", { name: "Guided set-up" });
const section = (page: Page, name: string) => page.getByRole("region", { name });

const STEPS = [
  "Name and promise",
  "Palette",
  "Typefaces",
  "Logo",
  "Voiceover",
  "Video rules",
  "Profile kits",
];

test("a full set-up runs through all seven steps to a ready brand", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("brand-setup-start", { path: PATH });
  const setup = panel(page);
  await expect(setup.getByRole("textbox", { name: "Brand idea" })).toHaveValue(/small machines/);
  await setup.getByRole("button", { name: "Start set-up" }).click();

  for (const [i, step] of STEPS.entries()) {
    const options = setup.getByRole("list", { name: `${step} options` });
    await expect(options).toBeVisible();
    if (step === "Logo")
      await expect(options.getByRole("img", { name: "Logo option 1" })).toBeVisible();
    await options.getByRole("button", { name: "Pick option 1" }).click();
    await expect(setup.getByText(`${i + 1} of 7 picked`)).toBeVisible();
  }
  await expect(setup.getByText("Set-up done.")).toBeVisible();

  for (const part of STEPS) {
    await expect(section(page, part).getByText("Done", { exact: true })).toBeVisible();
  }
  await expect(page.getByText("7 of 7", { exact: true })).toBeAttached(); // header stats hide on phones
  await expect(section(page, "Logo").getByRole("img", { name: "Logo" })).toBeVisible();
  await expect(section(page, "Palette").getByRole("textbox", { name: "ink colour" })).toHaveValue(
    "#0e1726",
  );

  // The picks are stored: they're still there after a reload.
  await page.reload();
  await expect(panel(page).getByText("7 of 7 picked")).toBeVisible();
  await expect(
    section(page, "Profile kits").getByText("@tinyengines, @tinyengines.videos"),
  ).toBeVisible();
});

test("a note and redo shows new options for the same step", async ({ page, loadScenario }) => {
  await loadScenario("brand-setup-palette", { path: PATH });
  const setup = panel(page);
  await expect(setup.getByText("1 of 7 picked")).toBeVisible();
  const options = setup.getByRole("list", { name: "Palette options" });
  await expect(options.getByText("ink #0e1726")).toBeVisible();
  await setup.getByRole("textbox", { name: "None of these? Say what to change" }).fill("Warmer");
  await setup.getByRole("button", { name: "Redo with note" }).click();
  await expect(setup.getByText("Your note: Warmer")).toBeVisible();
  await expect(setup.getByText("try 2")).toBeVisible();
  await expect(options.getByText("ink #fbf7ef")).toBeVisible();
  await options.getByRole("button", { name: "Pick option 1" }).click();
  await expect(setup.getByText("2 of 7 picked")).toBeVisible();
  await expect(section(page, "Palette").getByRole("textbox", { name: "ink colour" })).toHaveValue(
    "#fbf7ef",
  );
  await expect(setup.getByRole("list", { name: "Typefaces options" })).toBeVisible();
});
