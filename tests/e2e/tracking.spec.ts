import { expect, test } from "./fixtures";

// Tracking (ADR 0010): daily views first, filters by period, platform, account and routine, the
// videos window, and Refresh fetching the latest numbers (scenario tracking: 3 accounts, 90 days).

test("today's views lead, and the filters narrow everything", async ({ page, loadScenario }) => {
  await loadScenario("tracking", { path: "/tracking" });
  await expect(page.getByRole("heading", { level: 1, name: "Tracking" })).toBeVisible();

  const today = page.getByTestId("views-today");
  await expect(today).toHaveText(/^\d[\d,]*$/);
  const allToday = await today.innerText();
  await expect(page.getByTestId("views-best")).not.toHaveText("—");
  await expect(page.getByTestId("daily-chart")).toBeVisible();

  // Posts a day: the total and its average, and a chart of its own.
  await expect(page.getByTestId("posts-total")).toHaveText(/^[1-9]\d*$/);
  await expect(page.getByTestId("posts-per-day")).toHaveText(/^\d+(\.\d)? a day on average$/);
  // Views a video: the average lifetime views of the videos posted in the period.
  await expect(page.getByTestId("views-per-video")).toHaveText(/^[\d,]+$/);
  await page.getByRole("tab", { name: "Posts" }).click();
  await expect(page.getByRole("heading", { name: "Daily posts" })).toBeVisible();
  await page.getByRole("tab", { name: "Views" }).click();

  const rows = page.getByTestId("tracking-videos").locator("tbody tr");
  const allRows = await rows.count();
  expect(allRows).toBeGreaterThan(50);

  // One account: fewer videos, today's views no higher.
  await page.getByRole("combobox", { name: "Account" }).selectOption({ label: "@codingjourney" });
  await expect(page).toHaveURL(/[?&]account=/);
  await expect.poll(() => rows.count()).toBeLessThan(allRows);
  const oneToday = Number((await today.innerText()).replaceAll(",", ""));
  expect(oneToday).toBeLessThanOrEqual(Number(allToday.replaceAll(",", "")));

  // Platforms without a connected account can't be picked yet.
  await expect(page.getByRole("tab", { name: "TikTok" })).toBeDisabled();

  // The period lives in the URL and survives a reload.
  await page.getByRole("tab", { name: "7 days" }).click();
  await expect(page).toHaveURL(/[?&]range=7d/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "7 days" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("combobox", { name: "Account" })).not.toHaveValue("all");
});

test("Refresh fetches the latest numbers and keeps the history", async ({ page, loadScenario }) => {
  await loadScenario("tracking", { path: "/tracking" });
  const total = page.getByTestId("views-total");
  await expect(total).toHaveText(/\d/);
  const before = await total.innerText();

  await page.getByTestId("tracking-refresh").click();
  await expect(page.getByTestId("tracking-refresh")).toBeEnabled({ timeout: 20_000 });
  // In the header's stats line (hidden on phones, like every tab's).
  await expect(page.getByText("Updated just now")).toBeAttached();
  // The fake provider agrees with the scenario's history, so nothing moves.
  await expect(total).toHaveText(before);
});

test("searching the videos window", async ({ page, loadScenario }) => {
  await loadScenario("tracking", { path: "/tracking" });
  const rows = page.getByTestId("tracking-videos").locator("tbody tr");
  // Newest first by default.
  await expect(page.getByLabel("Sort videos")).toHaveValue("newest");
  const dates = await rows
    .locator("time")
    .evaluateAll((els) => els.map((e) => e.getAttribute("datetime") ?? ""));
  expect(dates.length).toBeGreaterThan(1);
  expect(dates).toEqual([...dates].sort().reverse());
  await page.getByRole("searchbox", { name: "Search videos" }).fill("moon");
  await expect(rows.first()).toContainText("How the moon causes tides");
  for (const text of await rows.allInnerTexts()) expect(text).toContain("moon");
});

test("tokens: the period's total and each Factory video's count, linking to the video", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("tracking", { path: "/tracking" });
  await expect(page.getByTestId("tokens-total")).toHaveText(/^\d+(\.\d)?[KM]$/);
  await page.getByLabel("Sort videos").selectOption("tokens");
  const first = page.getByTestId("tracking-videos").locator("tbody tr").first();
  const count = first.getByRole("link", { name: /^\d+(\.\d)?[KM]$/ });
  await expect(count).toHaveAttribute("href", /^\/factory\/[0-9a-f-]{36}$/);
  await count.click();
  await expect(page.locator("header")).toContainText("Claude tokens");

  // Another account's videos weren't made by the Factory: no counts yet.
  await page.goto("/tracking");
  await page.getByRole("combobox", { name: "Account" }).selectOption({ label: "@trip.app" });
  await expect(page.getByTestId("tokens-empty")).toBeVisible();
});

test("filtering by routine: what it's about first, then only its videos", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("tracking", { path: "/tracking" });
  const posts = page.getByTestId("posts-total");
  const allPosts = Number(await posts.innerText());
  await expect(page.getByTestId("routine-about")).toHaveCount(0);

  await page
    .getByRole("combobox", { name: "Routine" })
    .selectOption({ label: "Dev explainers, 6 weeks" });
  await expect(page).toHaveURL(/routine=[0-9a-f-]{36}/);
  const about = page.getByTestId("routine-about");
  await expect(about.getByRole("heading", { name: "Dev explainers, 6 weeks" })).toBeVisible();
  await expect(about).toContainText("Short explainers on how developer tools work");
  await expect(about).toContainText("@codingjourney");
  await expect(about).toContainText("Explainer 75%, brainteaser 25%");
  // How it went, and a way to see why some videos didn't post.
  await expect(about.getByTestId("routine-about-outcome")).toContainText(
    /^\d+ of \d+ posted · 1 skipped · 1 missed/,
  );
  await expect(about.getByRole("link", { name: "See why" })).toHaveAttribute(
    "href",
    /^\/routines\/[0-9a-f-]{36}$/,
  );
  await expect(about.getByRole("link", { name: "Open routine" })).toHaveAttribute(
    "href",
    /^\/routines\/[0-9a-f-]{36}$/,
  );
  await expect(posts).not.toHaveText(String(allPosts));
  const routinePosts = Number(await posts.innerText());
  expect(routinePosts).toBeGreaterThan(0);
  expect(routinePosts).toBeLessThan(allPosts);
  // Every video in the window is one of the routine's Factory videos.
  const rows = page.getByTestId("tracking-videos").locator("tbody tr");
  await expect(rows).toHaveCount(routinePosts);

  // The filter survives a reload; "Not from a routine" drops the description.
  await page.reload();
  await expect(page.getByTestId("routine-about")).toBeVisible();
  await page.getByRole("combobox", { name: "Routine" }).selectOption("none");
  await expect(page.getByTestId("routine-about")).toHaveCount(0);
  await expect(posts).toHaveText(String(allPosts - routinePosts));
});
