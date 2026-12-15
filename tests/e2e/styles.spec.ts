import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// BC-62: the Styles tab: a library of video styles, a carousel per card and a page per style.
// The library is a static mirror from video-editor, so no scenario is needed.

const items = (page: Page) => page.getByTestId("style-item");
const item = (page: Page, name: string) =>
  items(page).filter({ has: page.getByTestId("style-name").getByText(name, { exact: true }) });
const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 760;

test("the Styles tab lists the library and filters it", async ({ page }) => {
  await page.goto("/styles");
  await expect(page.getByRole("heading", { level: 1, name: "Styles" })).toBeVisible();
  const total = await items(page).count();
  expect(total).toBeGreaterThan(5);

  await page
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: /Candidates/ })
    .click();
  const candidates = await items(page).count();
  expect(candidates).toBeGreaterThan(0);
  expect(candidates).toBeLessThan(total);
  await expect(items(page).first().getByText("Candidate", { exact: true })).toBeVisible();
});

test("a card's arrows appear on hover and move its carousel, dots and label", async ({ page }) => {
  test.skip(!isDesktop(page), "phones swipe; the arrows are desktop only");
  await page.goto("/styles");
  const card = item(page, "Real terrain");
  const next = card.getByRole("button", { name: "Next example" });
  await expect(card.getByTestId("style-from")).toHaveText("Grand canyon 01");
  await expect(next).toHaveCSS("opacity", "0");

  await card.getByTestId("style-card").hover();
  await expect(next).toHaveCSS("opacity", "1");
  for (let i = 0; i < 4; i++) {
    await next.click();
    await expect(card.getByTestId("style-count")).toHaveText(`${i + 2}/6`);
  }
  await expect(card.getByTestId("style-from")).toHaveText("Moon tides 01");
  await expect(card.getByTestId("style-dot").nth(4)).toHaveAttribute("data-on", "");
  // Clicking an arrow moves the carousel; it doesn't open the style.
  await expect(page).toHaveURL(/\/styles$/);
});

test("clicking a card opens the style's page with every section", async ({ page }) => {
  await page.goto("/styles");
  await item(page, "Realistic 3D").getByTestId("style-card").click();
  await expect(page).toHaveURL(/\/styles\/realistic-3d$/);
  await expect(page.getByRole("heading", { level: 1, name: "Realistic 3D" })).toBeVisible();
  for (const h of [
    "Examples",
    "How it’s made",
    "References",
    "Versions",
    "Open issues",
    "Lessons",
    "Scorecard",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${h}`) })).toBeVisible();
  }
  await expect(page.getByText("Code history 01").first()).toBeVisible();
  await expect(page.getByTestId("style-brief")).toContainText("Photoreal macro 3D");
  await expect(page.getByTestId("style-issue").first()).toBeVisible();

  await page.getByRole("link", { name: "All styles" }).click();
  await expect(page).toHaveURL(/\/styles$/);
});

test("a candidate's page shows the demo's brief and shot plan; unknown styles 404", async ({
  page,
}) => {
  await page.goto("/styles/model-diorama");
  await expect(page.getByRole("heading", { level: 1, name: "Model diorama" })).toBeVisible();
  await expect(page.getByText("Demo brief (from STYLE.md)")).toBeVisible();
  await expect(page.getByText("Shot plan of the demo")).toBeVisible();

  const res = await page.goto("/styles/no-such-style");
  expect(res?.status()).toBe(404);
});

test("the 3D science shorts kit has a card and a page with its own brief pattern", async ({
  page,
}) => {
  await page.goto("/styles");
  const item = page.getByTestId("style-item").filter({ hasText: "3D science shorts" });
  await expect(item).toBeVisible();
  await item.getByTestId("style-card").click();
  await expect(page).toHaveURL(/\/styles\/3d-science-shorts$/);
  await expect(page.getByRole("heading", { level: 1, name: "3D science shorts" })).toBeVisible();
  await expect(page.getByText("Brief pattern (from the kit's SKILL.md)")).toBeVisible();
  await expect(page.getByText("Shot pattern (from the kit's look.md)")).toBeVisible();
});

test("the Fern-style kit has a card and a page with its scene table", async ({ page }) => {
  await page.goto("/styles");
  const item = page.getByTestId("style-item").filter({ hasText: "Faceless 3D documentary" });
  await expect(item).toBeVisible();
  await item.getByTestId("style-card").click();
  await expect(page).toHaveURL(/\/styles\/faceless-3d-documentary$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Faceless 3D documentary" }),
  ).toBeVisible();
  await expect(page.getByText("Script pattern (from the kit's SKILL.md)")).toBeVisible();
  await expect(page.getByText("Scene for each line (from the kit's SKILL.md)")).toBeVisible();
});
