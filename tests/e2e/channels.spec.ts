import type { Page } from "@playwright/test";
import { stableUuid } from "../../src/lib/hash";
import { CHANNEL_HANDLE } from "../../src/lib/scenarios/linked-channels";
import { expect, test } from "./fixtures";

// ADR 0010: an account with a linked channel. The due post goes out on the account and on its
// channel; the Accounts tab lists the channel on the account's row and in its drawer, not as a
// row of its own.

async function runTick(page: Page, runs: number, expected: string) {
  await page.getByRole("button", { name: "Run tick now" }).click();
  const result = page.getByTestId("tick-result");
  await expect(result).toHaveAttribute("data-runs", String(runs));
  await expect(result).toHaveText(expected);
}

test("linked-channels: one due post is published on the account and on its channel", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("linked-channels", { path: "/dev" });
  await runTick(page, 1, "Tick done: 1 uploaded, 1 copied to linked channels.");
  await runTick(page, 2, "Tick done: 1 published, 1 uploaded.");
  await runTick(page, 3, "Tick done: 1 published.");
  await runTick(page, 4, "Tick done: nothing was due.");

  // The canvas shows the account's lane only; the copy on the channel isn't a card of its own.
  await page.goto("/workflow");
  await expect(page.getByRole("region", { name: "Workflow canvas" })).toHaveAttribute(
    "data-ready",
    "true",
  );
  await expect(
    page.locator(`[data-post="${stableUuid("linked-channels", "post", "due")}"]`),
  ).toHaveAttribute("data-kind", "posted");
});

test("linked-channels: the channel shows on its account's row and drawer", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("linked-channels", { path: "/accounts" });
  await expect(page.locator(`[data-account="${CHANNEL_HANDLE}"]`)).toHaveCount(0);
  const row = page.locator('[data-account="linked.account"]');
  await expect(row.locator("[data-platforms]")).toHaveText("Instagram · Sandbox");

  await row.getByRole("button", { name: "Details for @linked.account" }).click();
  const channels = page.getByTestId("drawer-account").locator('[data-section="channels"]');
  await expect(channels.getByRole("heading", { name: "Also posts to" })).toBeVisible();
  await expect(channels.locator('[data-channel="fake"]')).toContainText(`@${CHANNEL_HANDLE}`);
  // TikTok and YouTube are linked in the Live workspace.
  await expect(channels.locator('[data-channel="tiktok"]')).toContainText(
    "link channels in the Live workspace",
  );
  await expect(channels.getByRole("button", { name: "Unlink" })).toBeVisible();
});
