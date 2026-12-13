import { stableUuid } from "../../src/lib/hash";
import { expect, test } from "./fixtures";

// Version reports (BC-54…56; playbook Ch 2, 6, 8, 9, 12): check chips on each version, a video's
// reports page (checks, stills, revision log, cost, empty Insights slots), a skipped routine slot,
// and the cost card on Tracking.

const video = (scenario: string) => `/factory/${stableUuid(scenario, "production", "tides")}`;

test("each version shows its checks; the reports open from the video", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-qa-checks", { path: video("factory-qa-checks") });
  await page.getByRole("tab", { name: /^Versions/ }).click();
  const v1 = page.locator('[data-version="1"]').first();
  await expect(v1.getByTestId("qa-chips")).toContainText("1 fail");
  await expect(v1.getByTestId("visual-chip")).toHaveText("Visual 11/14");
  const v3 = page.locator('[data-version="3"]').first();
  await expect(v3.getByTestId("qa-chips")).not.toContainText("fail");
  await v1.click();
  await expect(page.getByTestId("version-qa")).toContainText("Failing: timing.lastWord");

  // The header link stays at the top of the page; selecting a version can scroll it half out of
  // view, so check where it points and follow the link next to the version's checks.
  await expect(page.getByTestId("open-reports")).toHaveAttribute(
    "href",
    `${video("factory-qa-checks")}/reports`,
  );
  await page.getByTestId("version-qa").getByRole("link", { name: "See the reports" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole("heading", { name: "Checks per version" })).toBeVisible();
});

test("the reports page: checks failing first, stills, the revision log, cost and empty Insights slots", async ({
  page,
  loadScenario,
}) => {
  const path = `${video("factory-reports")}/reports`;
  await loadScenario("factory-reports", { path });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Reports:");

  const checks = page.getByTestId("report-checks");
  // v1, opened: its timing group (with the fail) comes first, the fail first inside it.
  await checks.locator('details[data-version="1"] summary').click();
  const v1 = checks.locator('details[data-version="1"]');
  await expect(v1.locator("[data-category]").first()).toHaveAttribute("data-category", "timing");
  await expect(v1.locator('tr[data-status="fail"]')).toContainText("timing.lastWord");
  await expect(v1.getByTestId("visual-score")).toContainText("11 of 14, not passed");

  await expect(page.getByTestId("report-stills").locator("img").first()).toBeVisible();
  await expect(
    page
      .getByTestId("report-stills")
      .getByRole("img", { name: /Contact sheet/ })
      .first(),
  ).toBeVisible();

  const log = page.getByTestId("report-revisions");
  await expect(log).toContainText("Revise session");
  await expect(log).toContainText("Render: redo");
  await expect(log).toContainText("Rework: voice");
  await expect(log).toContainText("v1: 1 check fails");

  await expect(page.getByTestId("report-revision-share")).toHaveText(/^\d+%$/);
  await expect(page.getByTestId("report-snapshots-empty")).toBeVisible();
  await expect(page.getByTestId("report-readings-empty")).toBeVisible();
});

test("a routine skips a video whose checks still fail, and links to its reports", async ({
  page,
  loadScenario,
}) => {
  const path = `/routines/${stableUuid("routine-skipped", "routine", "weekend")}`;
  await loadScenario("routine-skipped", { path });
  const skipped = page.locator('[data-testid="routine-slot"][data-slot-status="skipped"]');
  await expect(skipped).toContainText("timing.lastWord, sync.captions");
  await skipped.getByRole("link", { name: "See its reports" }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByTestId("report-slot-message")).toContainText("Not redone, never posted");
  await expect(page.getByTestId("self-review")).toContainText("not passed");
});

test("Tracking shows what a published video cost and warns about fix-heavy routines", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("tracking", { path: "/tracking" });
  const costs = page.getByTestId("costs");
  await expect(costs.getByTestId("cost-per-video")).toHaveText(/^\$\d/);
  await expect(costs.getByTestId("revision-share")).toHaveText(/^\d+%$/);
  await expect(costs.getByTestId("renders-per-video")).toHaveText(/^\d/);
  await expect(costs.getByTestId("costs-by-routine")).toContainText("Dev explainers, 6 weeks");
  await expect(costs.getByTestId("revision-warning").first()).toContainText(
    "Dev explainers, 6 weeks",
  );
});
