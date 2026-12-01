import { expect, test } from "./fixtures";

// BC-25…28: the Content Factory on the Sandbox. The fake runner plays every Claude session, and the
// generation proxy uses its fake provider: no session, no money.

const FACTORY = { path: "/factory" };

test("makes a free video from the idea to the queue", async ({ page, loadScenario }) => {
  await loadScenario("factory-new", FACTORY);
  await expect(page.getByRole("heading", { level: 1, name: "Content Factory" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No videos yet" })).toBeVisible();

  await page.getByRole("button", { name: "New video" }).first().click();
  await expect(page).toHaveURL(/\/factory\/[0-9a-f-]{36}$/);

  // The idea saves when the field loses focus.
  await page.getByLabel("Idea", { exact: true }).fill("How the moon causes tides");
  await page.getByLabel("Idea", { exact: true }).blur();
  await expect(page.getByText("Saved.")).toBeVisible();

  // Style: five packs, four with an example frame from a past project.
  const styleCards = page.locator("[data-style]");
  await expect(styleCards).toHaveCount(5);
  await expect(page.locator("[data-style] img")).toHaveCount(4);
  await page.locator('[data-style="realistic-3d"]').click();
  await expect(page.locator('[data-style="realistic-3d"]')).toHaveAttribute(
    "data-selected",
    "true",
  );

  // Voice and music: scrollable lists with play buttons.
  const voices = page.getByTestId("voice-list");
  await expect(voices.getByRole("button", { name: /^Play American male/ })).toBeEnabled();
  await expect(
    voices.getByRole("button", { name: /No sample for American female/ }),
  ).toBeDisabled();
  await voices.locator('[data-voice="design-m2"]').click();
  const music = page.getByTestId("music-list");
  await expect(music).toContainText(
    'Music: "Floating Cities" by Kevin MacLeod (incompetech.com), CC BY 4.0',
  );
  await music.locator('[data-track="floating-cities"]').click();
  await expect(music.locator('[data-track="floating-cities"]')).toHaveAttribute(
    "data-selected",
    "true",
  );

  await page.getByRole("button", { name: "Start production" }).click();
  // Free steps approve themselves by default: nothing to click from idea to render.
  for (const step of ["idea", "script", "style", "visuals", "render"]) {
    await expect(page.locator(`[data-step="${step}"]`)).toHaveAttribute(
      "data-status",
      "approved",
      { timeout: 20_000 },
    );
  }
  await expect(page.getByTestId("recipe")).toContainText("realistic-3d");
  // Scheduling lives on Ready to post (BC-43): the Make tab links there.
  await page.getByRole("button", { name: "Open Ready to post" }).click();
  await expect(page.getByTestId("caption-options")).toContainText("CC BY 4.0");
  // A cover from a frame, the caption draft, then Schedule (which saves and marks it ready).
  const video = page.getByTestId("cover").locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Use this frame" }).click();
  await expect(page.getByTestId("cover-image")).toBeVisible();
  // The first caption draft is already in place, credits included.
  await expect(page.getByTestId("caption-options").getByRole("radio").first()).toBeChecked();
  await page.getByRole("button", { name: /^Schedule v1 for @codingjourney/ }).click();
  await expect(page.getByTestId("toast")).toContainText("v1 scheduled for @codingjourney");
  await expect(page.getByTestId("scheduled")).toContainText("@codingjourney");
  // The same video can't go to a second account: the Make tab offers a remake instead.
  await page.getByRole("tab", { name: "Make" }).click();
  await expect(page.getByRole("button", { name: /^Remake for @maya.explains/ })).toBeVisible();

  // On the Workflow canvas like any post, with its recipe in the drawer.
  await page.getByRole("link", { name: "Open the Workflow" }).click();
  const canvas = page.getByRole("region", { name: "Workflow canvas" });
  await expect(canvas).toHaveAttribute("data-ready", "true");
  const card = page.locator('[data-column="codingjourney"] [data-kind="pinned"]').first();
  await card.focus();
  await page.keyboard.press("Enter");
  const recipe = page.getByRole("dialog").locator('[data-section="recipe"]');
  await expect(recipe).toContainText("realistic-3d");
  await expect(recipe).toContainText("floating-cities");
});

test("lists every video and shows progress, waiting and failed steps", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-pipeline", FACTORY);
  const table = page.getByRole("list", { name: "Videos" });
  await expect(table.getByRole("listitem")).toHaveCount(5);
  await expect(table).toContainText("Waiting for you");
  await expect(table).toContainText("Ready to schedule");
  await expect(table).toContainText("Failed");

  await table.getByRole("link", { name: /How a git merge works/ }).click();
  await expect(page.getByRole("progressbar", { name: "Render progress" })).toHaveAttribute(
    "aria-valuenow",
    "60",
  );

  await page.goto("/factory");
  await page.getByRole("link", { name: /Why ice floats/ }).click();
  const failed = page.locator('[data-step="style"]');
  await expect(failed).toHaveAttribute("data-status", "failed");
  await expect(failed).toContainText("Remotion couldn't load the paper texture");
  await failed.getByRole("button", { name: /^Redo/ }).click();
  // A free step approves itself by default, so the redo runs on without waiting for a click.
  await expect(failed).toHaveAttribute("data-status", /^(running|waiting|approved)$/);
  await expect(failed).not.toContainText("Remotion couldn't load the paper texture");
});

test("the avatar quote is paid: it shows the estimate first and spend after", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-avatar-quote", FACTORY);
  await page.getByRole("link", { name: "How tides work" }).click();
  const quote = page.locator('[data-step="face_quote"]');
  await expect(quote.getByTestId("face-quote")).toContainText("$1.05");
  await expect(quote).toContainText("Paid");
  await quote.getByRole("button", { name: "Approve and pay up to $1.05" }).click();
  await expect(quote).toHaveAttribute("data-status", "approved");
  await expect(page.getByTestId("gen-jobs").locator("li")).toHaveCount(3);
  await expect(page.locator("header")).toContainText("$0.84");
});

test("over the monthly cap the quote can't be approved", async ({ page, loadScenario }) => {
  await loadScenario("factory-over-cap", FACTORY);
  await page.getByRole("link", { name: "Why the sea is salty" }).click();
  const quote = page.locator('[data-step="face_quote"]');
  await expect(quote).toContainText("Autopilot paused");
  await quote.getByRole("button", { name: /^Approve and pay/ }).click();
  await expect(page.getByTestId("toast")).toContainText("monthly cap");
  await expect(quote).toHaveAttribute("data-status", "waiting");
});

test("reworking the voice keeps the paid avatar clips; a slot redo pays", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-rework", FACTORY);
  await page.getByRole("link", { name: "How rainbows form" }).click();
  await expect(page.locator("header")).toContainText("$0.84");
  await expect(page.locator("#rework")).toContainText("keeps the 3 paid avatar clips");

  await page.getByLabel("What to redo", { exact: true }).selectOption("voice");
  await page.getByRole("button", { name: "Redo voice" }).click();
  // Voice and render are free, so they run again and approve themselves.
  await expect(page.locator('[data-step="render"]')).toHaveAttribute("data-status", "approved", {
    timeout: 20_000,
  });
  await expect(page.locator("header")).toContainText("$0.84");
  await expect(page.getByTestId("gen-jobs").locator("li")).toHaveCount(3);

  await page.getByLabel("What to redo", { exact: true }).selectOption("avatar_slot");
  await page.getByLabel("Slot", { exact: true }).selectOption("hook");
  const redoSlot = page.getByRole("button", { name: /Redo this avatar slot, paid \$0\.28/ });
  await expect(redoSlot).toBeVisible();
  await redoSlot.click();
  await expect(page.getByTestId("gen-jobs").locator("li")).toHaveCount(4);
  await expect(page.locator("header")).toContainText("$1.12");
});

test("settings: a key is stored masked and tested, models and caps are saved", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-new", { path: "/factory/settings" });
  const fal = page.locator('[data-provider="fal"]');
  await fal.getByLabel("fal.ai key").fill("fal-sandbox-secret-9876");
  await fal.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByTestId("masked-fal")).toHaveText("•••• 9876");
  // The key itself never comes back to the page.
  await expect(page.locator("body")).not.toContainText("fal-sandbox-secret");
  await fal.getByRole("button", { name: "Test key" }).click();
  await expect(fal).toContainText("Tested");

  const models = page.getByTestId("settings-models");
  await expect(models.locator('[data-model="hedra-character-3"] input')).toBeDisabled();
  await models.locator('[data-model="fal-kling-avatar-std"] input').check();
  await page.getByLabel("Default model", { exact: true }).selectOption("fal-kling-avatar-std");
  await page.getByRole("button", { name: "Save face models" }).click();
  await expect(page.getByTestId("toast")).toContainText("Face model settings saved");

  await page.getByLabel("Per video ($)").fill("3");
  await page.getByRole("button", { name: "Save caps" }).click();
  await expect(page.getByTestId("toast")).toContainText("$3.00 a video");
});

test("the avatar studio walks to v1, and a new voice makes v2", async ({ page, loadScenario }) => {
  await loadScenario("factory-new", { path: "/factory/avatars" });
  await expect(page.getByRole("table", { name: "Avatars" })).toContainText("Maya");
  await page.getByRole("link", { name: "New avatar" }).click();
  await page.getByLabel("Name").fill("Leo");
  await page.getByLabel("Account").selectOption({ label: "@codingjourney" });
  await page.getByRole("button", { name: "Open the studio" }).click();
  await expect(page).toHaveURL(/\/factory\/avatars\/[0-9a-f-]{36}$/);

  // 1. Persona drafts (free).
  await page.getByRole("button", { name: "Draft 3 personas" }).click();
  const persona = page.getByRole("radiogroup", { name: "Personas" }).getByRole("radio").first();
  await persona.click();
  await expect(persona).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  // 2. Portraits: paid, the estimate is on the button.
  await page.getByRole("button", { name: "Generate (paid, ~$0.32)" }).click();
  const portrait = page.getByRole("radiogroup", { name: "Portraits" }).getByRole("radio").nth(1);
  await portrait.click({ force: true });
  await expect(portrait).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  // 3. Face pack: approve four.
  await page.getByRole("button", { name: /^Generate \(paid/ }).click();
  for (const label of ["Frontal", "Three-quarter left", "Three-quarter right", "Smile"]) {
    await page.getByRole("button", { name: `Approve ${label}` }).click();
    await expect(page.getByTestId("face-pack")).toContainText(`${label}: approved`);
  }
  await page.getByRole("button", { name: "Continue" }).click();
  // 4. Voice: a blind pick.
  await page.getByRole("button", { name: "Load 3 voices" }).click();
  const voices = page.getByRole("radiogroup", { name: "Voices" });
  await expect(voices).toContainText("Voice A");
  await voices.getByRole("radio").first().click();
  await expect(voices.getByRole("radio").first()).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  // 5. Screen test, then v1.
  await page.getByRole("button", { name: /^Generate/ }).click();
  const test1 = page.getByRole("radiogroup", { name: "Screen tests" }).getByRole("radio").first();
  await test1.click();
  await expect(test1).toBeChecked();
  await page.getByRole("button", { name: "Approve and save as v1" }).click();
  await expect(page.getByTestId("avatar-versions")).toContainText("v1");

  await page.getByLabel("Avatar voice").selectOption("design-f2");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByTestId("toast")).toContainText("Saved as v2");
  await expect(page.getByTestId("avatar-versions")).toContainText("v2");
});

test("hero 3D asset: Matthew picks a model (paid, priced) with a reason, then compares", async ({
  page,
  loadScenario,
}) => {
  await loadScenario("factory-hero-proposal", { path: "/factory" });
  await page.getByRole("link", { name: "How the Las Vegas Sphere works" }).click();
  const card = page.locator('[data-hero="vegas-sphere-1"]');
  await expect(card).toContainText("Waiting for you");
  await expect(card.getByTestId("hero-score")).toContainText("focal=1 secs=4 frame=close");
  await expect(card.getByRole("group", { name: "three.js version" }).locator("img")).toHaveCount(2);
  const generate = card.getByRole("button", {
    name: /^Generate with Tripo v2.5 \(fal\), paid \$0\.30/,
  });
  await expect(generate).toBeDisabled(); // a reason first
  await card.getByLabel(/Why/).fill("Close-up for 4 s");
  await generate.click();
  await expect(card.getByTestId("hero-decisions")).toContainText(
    "Generate with tripo-v2.5 (up to $0.30)",
  );

  await loadScenario("factory-hero-compare", { path: "/factory" });
  await page.getByRole("link", { name: "How the Las Vegas Sphere works" }).click();
  const compare = page.locator('[data-hero="vegas-sphere-1"]');
  await expect(compare).toContainText("Compare and pick");
  await expect(compare.getByRole("group", { name: "Generated version" })).toBeVisible();
  await compare.getByLabel(/Why/).fill("The seams read better");
  await compare.getByRole("button", { name: "Use generated" }).click();
  await expect(compare.getByTestId("hero-decisions")).toContainText(
    "After comparing: Use generated",
  );
});
