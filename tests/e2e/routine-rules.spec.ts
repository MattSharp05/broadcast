import type { Page } from "@playwright/test";
import { stableUuid } from "../../src/lib/hash";
import { expect, test } from "./fixtures";

// ADR 0014: a routine set up from an account on the Workflow tab, with a rule for each post of the
// day and the schedule shown before saving; and a routine whose last post is an image carousel.

const slots = (page: Page) => page.getByTestId("routine-slot");
const rows = (page: Page) => page.getByTestId("schedule-row");

test("from an account on Workflow: 5 a day for 5 days, a rule per post, the schedule beforehand", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("canvas-busy");
  await expect(page.getByRole("region", { name: "Workflow canvas" })).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page
    .locator('[data-column="codingjourney"]')
    .getByRole("link", { name: /Set up a routine/ })
    .click();
  await expect(page).toHaveURL(/\/routines\/new\?account=/);
  await expect(page.getByRole("checkbox", { name: /@codingjourney/ })).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(
    "5 a day on @codingjourney",
  );
  await expect(page.getByTestId("schedule-preview")).toContainText("25 posts");
  await expect(rows(page)).toHaveCount(25);

  await page.getByRole("button", { name: "A rule for each post" }).click();
  const rule = (n: number) => page.getByTestId("post-rule").nth(n - 1);
  await expect(page.getByTestId("post-rule")).toHaveCount(5);
  await rule(1).getByRole("combobox", { name: /Look/ }).selectOption("3d");
  await rule(2).getByRole("combobox", { name: /Look/ }).selectOption("2d");
  await rule(3).getByRole("combobox", { name: /Look/ }).selectOption("3d");
  await rule(5).getByRole("combobox", { name: "Kind" }).selectOption("carousel");
  // The schedule says what each post is before anything is saved.
  await expect(rows(page).filter({ hasText: "3D video" })).toHaveCount(10);
  await expect(rows(page).filter({ hasText: "2D video" })).toHaveCount(5);
  await expect(rows(page).filter({ hasText: /carousel/i })).toHaveCount(5);

  await page.getByRole("button", { name: "Save and plan videos" }).click();
  await expect(page).toHaveURL(/\/routines\/[0-9a-f-]{36}$/);
  await expect(slots(page)).toHaveCount(25);
  await expect(slots(page).filter({ hasText: "Rule: 3D video" })).toHaveCount(10);
  await expect(slots(page).filter({ hasText: /Rule: .*carousel/i })).toHaveCount(5);
});

test("approving a plan with rules makes the carousel; its slides show in the Content Factory", async ({
  page,
  loadScenario,
}) => {
  const id = stableUuid("routine-rules", "routine", "weekend");
  await loadScenario("routine-rules", { path: `/routines/${id}` });
  await page.getByRole("button", { name: "Approve plan and start" }).click();
  await expect(page.getByTestId("routine-status")).toHaveText("Running");
  const carousel = slots(page)
    .filter({ hasText: /Rule: .*carousel/i })
    .filter({ hasText: "Waiting for you" });
  await expect(carousel).toHaveCount(1);
  await carousel.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/factory\//);
  await page.goto(`${page.url().split("?")[0]}?tab=ready`);
  await expect(page.getByTestId("slides").first()).toBeVisible();
  await expect(page.getByTestId("slides").first().getByRole("img").first()).toBeVisible();
});
