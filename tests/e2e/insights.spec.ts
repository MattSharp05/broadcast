import { expect, test } from "./fixtures";

// Insights (ADR 0012): posts compared at the same age, rates with their denominators, medians by
// hook technique / structure / style / routine, and readings (scenarios insights and insights-due:
// eight videos 1–30 days old with snapshots at every age they reached).

test("compares videos at one age, with rates, medians and readings", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("insights", { path: "/insights" });
  await expect(page.getByRole("heading", { level: 1, name: "Insights" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Insights" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  const rows = page.getByTestId("insights-row");
  await expect(rows).toHaveCount(8);
  // Every rate names its denominator in the header.
  const compare = page.getByTestId("insights-compare");
  await expect(compare.locator("thead")).toContainText("avg watch ÷ length");
  await expect(compare.locator("thead")).toContainText("per 1,000 views");
  // A video without watch time shows n/a; others a percentage.
  await expect(
    compare.locator('td[data-rate="watchPct"]', { hasText: "n/a" }).first(),
  ).toBeVisible();
  await expect(compare.locator('td[data-rate="sendsPerReach"]').first()).toHaveText(/%$/);

  // Another age: fewer videos, and the URL keeps it.
  await page.getByRole("tab", { name: /^At 7 days/ }).click();
  await expect(rows).toHaveCount(4);
  await expect(page).toHaveURL(/[?&]age=7d/);
  await page.getByRole("tab", { name: /^At 28 days/ }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("tab", { name: /^At 24 hours/ }).click();

  // Medians by structure, then by routine.
  const medians = page.getByTestId("insights-median");
  await page.getByTestId("insights-medians").getByRole("tab", { name: "Structure" }).click();
  await expect(
    medians.filter({ hasText: "Misconception → correction → demonstration" }),
  ).toHaveCount(1);
  await page.getByTestId("insights-medians").getByRole("tab", { name: "Routine" }).click();
  await expect(medians).toHaveCount(1);
  await expect(medians.first()).toContainText("Explainer week");

  // Readings: observed lines and hypotheses, every snapshot but the newest.
  const readings = page.getByTestId("insights-reading");
  await expect(readings).toHaveCount(18);
  await expect(readings.first()).toContainText("Observed");
  await expect(page.getByTestId("insights-run")).toHaveText("Write readings now (1)");
});

test("write readings now: the Sandbox's fake session answers every due snapshot", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("insights-due", { path: "/insights" });
  await expect(page.getByTestId("insights-reading")).toHaveCount(0);
  await page.getByTestId("insights-run").click();
  await expect(page.getByTestId("toast")).toContainText("Wrote 19 readings");
  await expect(page.getByTestId("insights-reading")).toHaveCount(19);
  await expect(page.getByTestId("insights-run")).toHaveText("Readings up to date");
  await expect(page.getByTestId("insights-run")).toBeDisabled();
});
