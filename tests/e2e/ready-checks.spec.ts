import { join } from "node:path";
import { stableUuid } from "../../src/lib/hash";
import { expect, test } from "./fixtures";

// BC-61: the ready-to-post checks from the rule audit on the Sandbox. An avatar video on a
// Commercial account fails the NC credit, the repeated hashtag and the AI disclosure; ticking the
// disclosure on the Accounts page clears that one. One render can't go to two avatar accounts.

const video = `/factory/${stableUuid("factory-ready-compliance", "production", "tides")}`;

test("an avatar video on a commercial, undisclosed account fails three checks until fixed", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-ready-compliance", { path: video });
  await page.getByRole("tab", { name: "Ready to post" }).click();
  const checks = page.getByTestId("checks");
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(3);
  await expect(checks.locator('[data-check="nc_credits"]')).toContainText("CC BY-NC 4.0");
  await expect(checks.locator('[data-check="hashtag_repeats"]')).toContainText(
    "#moon repeats a word of the caption",
  );
  await expect(checks.locator('[data-check="ai_disclosure"]')).toContainText(
    "AI-generated profile label",
  );
  await expect(page.getByRole("button", { name: /^Schedule v1/ })).toBeDisabled();

  // The Accounts page: tick both items of @maya.explains's AI disclosure.
  await page.goto("/accounts");
  const row = page.locator('[data-account="maya.explains"]');
  await expect(row.getByTestId("ai-disclosure")).toBeVisible();
  await expect(
    page.locator('[data-account="codingjourney"]').getByTestId("ai-disclosure"),
  ).toHaveCount(0);
  // Each tick saves through a server action (a POST to the page): wait for both before reloading.
  for (const label of ["AI-generated label", "“AI creator” in bio"]) {
    const saved = page.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().includes("/accounts"),
    );
    await row.getByLabel(`${label} on @maya.explains`).check();
    await saved;
  }
  await page.reload();
  await expect(row.getByLabel("AI-generated label on @maya.explains")).toBeChecked();
  await expect(row.getByLabel("“AI creator” in bio on @maya.explains")).toBeChecked();

  await page.goto(video);
  await page.getByRole("tab", { name: "Ready to post" }).click();
  await expect(checks.locator('[data-check="ai_disclosure"]')).toHaveAttribute("data-ok", "true");
  await expect(checks.locator('[data-ok="false"]')).toHaveCount(2);

  // The session called its visual score passed with a 0: the reports page says it was overruled.
  await page.goto(`${video}/reports`);
  await expect(page.getByTestId("visual-disagrees").first()).toContainText(
    "The visual score said passed, but its scores fail",
  );
});

test("Add content refuses one video on two avatar accounts", async ({ page, loadScenario }) => {
  await loadScenario("add-content-personas");
  await expect(page.getByRole("region", { name: "Workflow canvas" })).toHaveAttribute(
    "data-ready",
    "true",
  );
  await page.getByTestId("add-content-button").click();
  const dialog = page.getByTestId("add-content");
  await dialog
    .getByTestId("add-content-file")
    .setInputFiles(join(process.cwd(), "tests/fixtures/video", "reel-9x16.mp4"));
  await expect(dialog).toContainText("1080 × 1920, 0:04");
  await dialog.getByLabel("Caption").fill("One video, two personas");
  await dialog.locator('[data-account="maya.explains"]').getByRole("checkbox").check();
  await dialog.locator('[data-account="leo.builds"]').getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Add to queue" }).click();
  await expect(dialog.getByTestId("add-content-error")).toContainText(
    "One render goes to one avatar account",
  );
  await expect(dialog.getByTestId("add-content-error")).toContainText(
    "@maya.explains and @leo.builds",
  );
});
