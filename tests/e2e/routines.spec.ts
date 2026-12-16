import type { Page } from "@playwright/test";
import { stableUuid } from "../../src/lib/hash";
import { expect, test } from "./fixtures";

// Routines (ADR 0009): from a template to a plan, approving the plan (the due videos build at
// once in the Sandbox), approving a finished video, and a routine that posts on its own.

const routinePage = (name: string) => `/routines/${stableUuid(name, "routine", "weekend")}`;
const slots = (page: Page) => page.getByTestId("routine-slot");
const status = (page: Page) => page.getByTestId("routine-status");

test("a routine from a template: save, plan the videos, see one brief per slot", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("routine-template", { path: "/routines" });
  await expect(page.getByRole("heading", { level: 1, name: "Routines" })).toBeVisible();
  await page.getByRole("link", { name: "Use for a new routine" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New routine" })).toBeVisible();

  // The template filled the rules: two voices ticked, its mix shown.
  await expect(page.getByText("Voices (2 ticked)")).toBeVisible();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Weekend teasers");
  await page.getByRole("checkbox", { name: /@codingjourney/ }).check();
  // Tomorrow 00:00 to the day after's end: 2 days × 10 posts.
  await expect(page.getByTestId("schedule-preview")).toContainText("20 videos");
  await page.getByRole("radio", { name: /Post automatically/ }).check();
  // One click saves the routine and plans its videos.
  await page.getByRole("button", { name: "Save and plan videos" }).click();

  await expect(page).toHaveURL(/\/routines\/[0-9a-f-]{36}$/);
  await expect(slots(page)).toHaveCount(20);
  await expect(page.getByTestId("toast")).toHaveText("Planned every video.");
  await expect(status(page)).toHaveText("Plan ready");
  await expect(slots(page).filter({ hasText: "Not planned yet" })).toHaveCount(0);
  await expect(slots(page).filter({ hasText: "Brainteaser" })).toHaveCount(8);
  await expect(slots(page).filter({ hasText: "Explainer" })).toHaveCount(12);
});

test("approving the plan builds the due videos; a finished one waits, then is scheduled", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("routine-planned", { path: routinePage("routine-planned") });
  await expect(status(page)).toHaveText("Plan ready");
  // Every planned slot names its script structure.
  await expect(slots(page).first()).toContainText("Structure: ");
  await page.getByRole("button", { name: "Approve plan and start" }).click();
  await expect(status(page)).toHaveText("Running");

  const waiting = slots(page).filter({ hasText: "Waiting for you" });
  await expect(waiting).toHaveCount(2);
  const first = waiting.first();
  await expect(first.getByRole("link")).toHaveAttribute("href", /^\/factory\//);
  await first.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("toast")).toContainText("scheduled for @codingjourney");
  // By status: a slot's history (collapsed) also names the states it went through.
  await expect(page.locator('[data-slot-status="scheduled"]')).toHaveCount(1);
  await expect(page.locator('[data-slot-status="review"]')).toHaveCount(1);
});

test("a routine that posts automatically schedules its due videos and shows past slots", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("routine-running", { path: routinePage("routine-running") });
  await expect(status(page)).toHaveText("Running");
  await expect(page.locator('[data-slot-status="posted"]')).toHaveCount(2);
  await expect(page.locator('[data-slot-status="missed"]')).toHaveCount(1);
  await expect(page.locator('[data-slot-status="failed"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByTestId("toast")).toContainText("2 scheduled");
  await expect(page.locator('[data-slot-status="scheduled"]')).toHaveCount(2);

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(status(page)).toHaveText("Paused");
});

test("switching a running routine to post automatically schedules what waits", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("routine-planned", { path: routinePage("routine-planned") });
  await page.getByRole("button", { name: "Approve plan and start" }).click();
  await expect(slots(page).filter({ hasText: "Waiting for you" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Approve all waiting (2)" })).toBeVisible();

  await page.getByRole("radio", { name: /Post automatically/ }).check();
  await expect(page.getByTestId("toast")).toHaveText(
    "Posting automatically. Scheduled 2 waiting videos.",
  );
  await expect(page.locator('[data-slot-status="scheduled"]')).toHaveCount(2);
  await expect(page.getByRole("button", { name: /Approve all waiting/ })).toHaveCount(0);
});

test("a finished routine says what happened to the videos that didn't post", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("routine-done", { path: "/routines" });
  const row = page.getByTestId("routine-row").filter({ hasText: "Weekend on @codingjourney" });
  await expect(row.getByTestId("routine-row-outcome")).toHaveText(
    "5 of 10 posted · 2 skipped · 2 missed · 1 failed",
  );
  await row.getByRole("link", { name: "Weekend on @codingjourney", exact: true }).click();
  await expect(page).toHaveURL(routinePage("routine-done"));

  const outcome = page.getByTestId("routine-outcome");
  await expect(outcome.getByTestId("routine-outcome-line")).toHaveText(
    "5 of 10 posted · 2 skipped · 2 missed · 1 failed",
  );
  await expect(outcome.getByTestId("not-posted-slot")).toHaveCount(5);
  await expect(outcome.getByTestId("not-posted-skipped")).toContainText("Its post was removed.");
  await expect(outcome.getByTestId("not-posted-failed")).toContainText("Remotion crashed twice");
  await expect(outcome.getByTestId("routine-errors")).toContainText("already queued");

  // A slot's history: every step it went through, not only its last reason.
  const removed = outcome
    .getByTestId("not-posted-slot")
    .filter({ hasText: "Its post was removed." });
  await removed.getByText(/^History/).click();
  await expect(removed.getByTestId("slot-history").locator("li")).toHaveText([
    /Building: A Claude session is making the video\./,
    /Scheduled: Scheduled for @codingjourney\./,
    /Error: This video is already queued\./,
    /Skipped: Its post was removed\./,
  ]);

  await expect(outcome.getByTestId("routine-activity")).toContainText("Paused: the routine spent");

  await page.getByRole("button", { name: "Not posted (5)" }).click();
  await expect(slots(page)).toHaveCount(5);
  await page.getByRole("button", { name: "Posted (5)", exact: true }).click();
  await expect(page.locator('[data-slot-status="posted"]')).toHaveCount(5);
  await expect(slots(page)).toHaveCount(5);
});
