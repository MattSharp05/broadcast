import { describe, expect, it } from "vitest";
import {
  ACCOUNT_CHECKS,
  deliveryChecks,
  nonCommercialCredits,
  repeatedHashtags,
  type DeliveryInput,
} from "./delivery";

// BC-61: the ready-to-post rules from the video-editor rule audit.

const base: DeliveryInput = {
  width: 1080,
  height: 1920,
  durationS: 40,
  bytes: 10_000_000,
  caption: "Why the moon makes two tides a day.\n\nVoice: AI (Qwen3-TTS)",
  credits: ["Voice: AI (Qwen3-TTS)"],
  hashtags: ["oceanscience", "astronomy"],
  avatar: false,
  aiFlag: false,
};
const check = (input: DeliveryInput, key: string) =>
  deliveryChecks(input).find((c) => c.key === key);

describe("hashtags that repeat a caption word", () => {
  it("finds pack and caption hashtags that are words of the caption, once each", () => {
    expect(
      repeatedHashtags("Why the Moon makes tides. #tides", ["moon", "#Moon", "astronomy"]),
    ).toEqual(["#moon", "#tides"]);
    expect(repeatedHashtags("Tides explained", ["tidesexplained"])).toEqual([]);
  });

  it("doesn't count credit lines or the caption's own hashtags as caption words", () => {
    const credits = ['Music: "Wallpaper" by Kevin MacLeod (incompetech.com), CC BY 4.0'];
    expect(repeatedHashtags(`Tides.\n\n${credits[0]}`, ["music", "wallpaper"], credits)).toEqual(
      [],
    );
    expect(repeatedHashtags("Tides. #science", ["science"])).toEqual([]);
  });

  it("fails the check naming the tags (a failing check blocks Mark ready, like every check)", () => {
    expect(check(base, "hashtag_repeats")).toMatchObject({ ok: true });
    expect(check({ ...base, hashtags: ["tides", "Moon"] }, "hashtag_repeats")).toEqual({
      key: "hashtag_repeats",
      ok: false,
      message:
        "#tides #Moon repeat words of the caption. Use hashtags that add words the caption doesn't say.",
    });
  });
});

describe("AI disclosure on avatar accounts", () => {
  const avatar = { ...base, avatar: true, aiFlag: true };

  it("needs the AI-generated label and the AI creator bio line before an avatar video is ready", () => {
    expect(check({ ...avatar, aiDisclosure: { label: true, bio: true } }, "ai_disclosure")).toEqual(
      { key: "ai_disclosure", ok: true, message: "" },
    );
    expect(
      check({ ...avatar, aiDisclosure: { label: false, bio: true } }, "ai_disclosure")?.message,
    ).toMatch(/turn on Instagram's AI-generated profile label, then tick/);
    expect(
      check({ ...avatar, aiDisclosure: { label: false, bio: false } }, "ai_disclosure")?.message,
    ).toMatch(/label and add “AI creator” to the bio/);
  });

  it("doesn't check videos without an avatar, or when the account isn't known", () => {
    expect(check({ ...base, aiDisclosure: { label: false, bio: false } }, "ai_disclosure")).toBe(
      undefined,
    );
    expect(check(avatar, "ai_disclosure")).toBe(undefined);
  });
});

describe("NonCommercial credits on commercial accounts", () => {
  it("knows a NonCommercial licence", () => {
    expect(
      nonCommercialCredits([
        'Music: "X" by Y, CC BY-NC 4.0',
        "Imagery: Z, CC BY-NC-SA 3.0",
        "Photo: W (NonCommercial use)",
        'Music: "Wallpaper" by Kevin MacLeod, CC BY 4.0',
        "Imagery: NCAR",
        "Voice: AI",
      ]),
    ).toEqual([
      'Music: "X" by Y, CC BY-NC 4.0',
      "Imagery: Z, CC BY-NC-SA 3.0",
      "Photo: W (NonCommercial use)",
    ]);
  });

  it("fails only on an account tagged Commercial", () => {
    const nc = { ...base, credits: [...base.credits, "Imagery: Z, CC BY-NC 4.0"] };
    expect(check({ ...nc, commercial: false }, "nc_credits")?.ok).toBe(true);
    expect(check(nc, "nc_credits")).toBe(undefined);
    const failed = check({ ...nc, commercial: true }, "nc_credits");
    expect(failed?.ok).toBe(false);
    expect(failed?.message).toMatch(/tagged Commercial.*Imagery: Z, CC BY-NC 4.0/);
  });

  it("marks the account checks a new render can't fix", () => {
    expect(ACCOUNT_CHECKS).toEqual(["ai_disclosure", "nc_credits"]);
  });
});
