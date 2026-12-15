import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// The Voices tab: a library of voices mirrored from video-editor, a card per voice that opens a
// panel under its row with the tones and the sample script line by line. Static, so no scenario.

const items = (page: Page) => page.getByTestId("voice-item");
const item = (page: Page, name: string) =>
  items(page).filter({ has: page.getByTestId("voice-name").getByText(name, { exact: true }) });

test("the Voices tab lists the library and filters it", async ({ page }) => {
  await page.goto("/voices");
  await expect(page.getByRole("heading", { level: 1, name: "Voices" })).toBeVisible();
  const total = await items(page).count();
  expect(total).toBeGreaterThan(10);

  await page
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: /Candidates/ })
    .click();
  const candidates = await items(page).count();
  expect(candidates).toBeGreaterThan(0);
  expect(candidates).toBeLessThan(total);
  await expect(items(page).first().getByText("Candidate", { exact: true })).toBeVisible();
});

test("a card's tone buttons change its line without opening it", async ({ page }) => {
  await page.goto("/voices");
  const card = item(page, "Warm friendly narrator");
  await expect(card.getByTestId("voice-card")).toContainText("Hook:");
  await card.getByRole("button", { name: "Payoff", exact: true }).click();
  await expect(card.getByTestId("voice-card")).toContainText("Payoff:");
  await expect(page.getByTestId("voice-panel")).toHaveCount(0);
});

test("clicking a card opens its panel with tones and direction, and it closes again", async ({
  page,
}) => {
  await page.goto("/voices");
  await item(page, "Warm friendly narrator").getByTestId("voice-name").click();
  const panel = page.getByTestId("voice-panel");
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/[?&]voice=m5/);
  await expect(
    panel.getByRole("heading", { level: 2, name: "Warm friendly narrator" }),
  ).toBeVisible();
  await expect(panel.getByTestId("voice-tone")).toHaveCount(5);
  await expect(panel.getByTestId("voice-direction").locator("tbody tr")).toHaveCount(5);

  // The player follows the tone picked.
  await panel
    .getByRole("group", { name: "Tone" })
    .getByRole("button", { name: "Question" })
    .click();
  await expect(panel.getByTestId("voice-player")).toContainText(
    "So how does a clock tell you where you are?",
  );

  await panel.getByRole("tab", { name: "How it’s made" }).click();
  await expect(panel.getByText("Design prompt")).toBeVisible();
  await expect(panel.getByText("Turbulence seat 01")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/voice=/);
});

test("?voice= opens a voice directly; the play button toggles", async ({ page }) => {
  await page.goto("/voices?voice=design-m2");
  const panel = page.getByTestId("voice-panel");
  await expect(
    panel.getByRole("heading", { level: 2, name: "Low, understated man" }),
  ).toBeVisible();
  const player = panel.getByTestId("voice-player");
  await player
    .getByRole("button", { name: "Play Low, understated man, Hook", exact: true })
    .click();
  await expect(
    player.getByRole("button", { name: "Pause Low, understated man, Hook", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
