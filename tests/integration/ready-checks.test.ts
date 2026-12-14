import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as jobPost } from "@/app/api/gen/face-jobs/route";
import { loadAccounts, saveAccountDisclosure } from "@/lib/db/accounts";
import { queueContent } from "@/lib/db/posts";
import { WORKSPACE_IDS } from "@/lib/db/workspaces";
import { mintFactoryToken } from "@/lib/factory/engine";
import { markReady, packChecks, savePack } from "@/lib/factory/studio";
import { stableUuid } from "@/lib/hash";
import { getScenario } from "@/lib/scenarios";
import { loadScenario } from "@/lib/scenarios/load";
import {
  ALLOWED_EMAIL,
  adminClient,
  askFirst,
  setAllowedEmail,
  signedInClient,
  type Db,
} from "./helpers";

// BC-61 against the local stack: the ready-to-post checks from the rule audit, one render per
// persona, the account's AI disclosure on the Accounts page, and the face proxy's 2 MB reference.

const admin = adminClient();
const SANDBOX = WORKSPACE_IDS.sandbox;
const NOW = new Date("2026-11-05T22:14:00Z");
const ctx = { db: admin, workspaceId: SANDBOX, now: NOW };
let owner: Db;

async function load(name: string) {
  const s = getScenario(name);
  if (!s) throw new Error(name);
  await loadScenario(admin, s, { fixedNow: NOW });
  await askFirst(admin, SANDBOX);
}

beforeAll(async () => {
  await setAllowedEmail(ALLOWED_EMAIL);
  owner = await signedInClient(ALLOWED_EMAIL);
});

afterAll(async () => {
  await setAllowedEmail(null);
  await admin.rpc("reset_sandbox");
});

describe("ready to post: account checks and hashtags", () => {
  const name = "factory-ready-compliance";
  const pid = stableUuid(name, "production", "tides");
  const v1 = stableUuid(name, "version", "1");
  const maya = stableUuid(name, "account", "maya");

  it("fails the NC credit, the repeated hashtag and the AI disclosure; only the account fixes two", async () => {
    await load(name);
    const { checks } = await packChecks(ctx, pid, v1, { coverOptional: true });
    expect(checks.filter((c) => !c.ok).map((c) => c.key)).toEqual([
      "nc_credits",
      "hashtag_repeats",
      "ai_disclosure",
    ]);
    // An account check failing: a routine doesn't redo the render for it.
    await expect(markReady(ctx, pid, v1, { coverOptional: true })).rejects.toMatchObject({
      code: "account_not_ready",
    });

    await saveAccountDisclosure(owner, SANDBOX, maya, "label", true);
    await saveAccountDisclosure(owner, SANDBOX, maya, "bio", true);
    await admin
      .from("social_accounts")
      .update({ tags: ["AI avatar"] })
      .eq("id", maya);
    const pack = await admin.from("delivery_packs").select("caption").eq("version_id", v1).single();
    await savePack(ctx, pid, v1, {
      caption: pack.data?.caption ?? "",
      hashtags: ["oceanscience"],
    });
    await markReady(ctx, pid, v1, { coverOptional: true });
    const ready = await admin
      .from("delivery_packs")
      .select("ready_at")
      .eq("version_id", v1)
      .single();
    expect(ready.data?.ready_at).not.toBeNull();
  });

  it("lists the disclosure on avatar accounts only, and saves it as the signed-in owner", async () => {
    await load(name);
    const before = await loadAccounts(owner, SANDBOX);
    expect(before.accounts.find((a) => a.handle === "maya.explains")?.disclosure).toEqual({
      label: false,
      bio: false,
    });
    expect(before.accounts.find((a) => a.handle === "codingjourney")?.disclosure).toBeNull();
    await saveAccountDisclosure(owner, SANDBOX, maya, "bio", true);
    const after = await loadAccounts(owner, SANDBOX);
    expect(after.accounts.find((a) => a.handle === "maya.explains")?.disclosure).toEqual({
      label: false,
      bio: true,
    });
  });
});

describe("one render, one persona", () => {
  const name = "add-content-personas";
  const id = (key: string) => stableUuid(name, "account", key);
  const media = () => ({
    storagePath: `${SANDBOX}/videos/${crypto.randomUUID()}.mp4`,
    thumbnailPath: null,
    durationS: 4,
    width: 1080,
    height: 1920,
    bytes: 1000,
  });
  const queue = (accountIds: string[], m: { media?: ReturnType<typeof media>; id?: string }) =>
    queueContent(owner, {
      workspaceId: SANDBOX,
      timezone: "Europe/London",
      now: NOW,
      media: m.media ?? null,
      existingMediaId: m.id,
      caption: "Day 42",
      accountIds,
      timing: { kind: "queue" },
    });

  it("refuses one render on two avatar accounts, at once or later; others are unaffected", async () => {
    await load(name);
    await expect(queue([id("maya"), id("leo")], { media: media() })).rejects.toMatchObject({
      code: "persona",
      message: expect.stringMatching(/@maya\.explains and @leo\.builds/) as unknown,
    });
    // Nothing was stored for the refused request.
    const none = await admin.from("posts").select("id").eq("workspace_id", SANDBOX);
    expect(none.data).toEqual([]);

    const out = await queue([id("maya"), id("cj")], { media: media() });
    expect(out.posts).toHaveLength(2);
    await expect(queue([id("leo")], { id: out.mediaId })).rejects.toMatchObject({
      code: "persona",
    });
    // Without an avatar, or on the same persona, the render can go out again.
    await queue([id("cj")], { id: out.mediaId });
    await queue([id("maya")], { id: out.mediaId });

    // A removed post no longer counts.
    await admin
      .from("posts")
      .update({ status: "removed" })
      .eq("media_id", out.mediaId)
      .eq("account_id", id("maya"));
    const moved = await queue([id("leo")], { id: out.mediaId });
    expect(moved.posts).toHaveLength(1);
  });
});

describe("face proxy: master reference ≤ 2 MB", () => {
  it("refuses a larger reference with 422 before anything is charged", async () => {
    await load("factory-avatar-quote");
    const pid = stableUuid("factory-avatar-quote", "production", "quote");
    const token = await mintFactoryToken(ctx, pid);
    const big = Buffer.alloc(2 * 1024 * 1024 + 10, 1).toString("base64");
    const res = await jobPost(
      new NextRequest("http://localhost/api/gen/face-jobs", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          video_id: pid,
          slot: "hook",
          model: "fal-kling-avatar-std",
          idempotency_key: "k-big",
          image: `data:image/jpeg;base64,${big}`,
          audio: "data:audio/wav;base64,AA",
          seconds: 5,
        }),
      }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      error: "reference_too_large",
      message: expect.stringMatching(
        /^The master reference image is 2\.0 MB; it must be 2 MB/,
      ) as unknown,
    });
    const jobs = await admin.from("gen_jobs").select("id").eq("idempotency_key", "k-big");
    expect(jobs.data).toEqual([]);
  });
});
