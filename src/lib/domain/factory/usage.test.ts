import { describe, expect, it } from "vitest";
import { buildReport, promptValues, usageByModel } from "../../../../scripts/claude-usage-hook.mjs";
import { parseUsageReport, tokenBreakdown, totalTokens } from "./usage";

const PROMPT = [
  "Broadcast Content Factory step. Follow .claude/skills/broadcast-factory/SKILL.md.",
  "BROADCAST_URL=https://broadcast.example/",
  "BROADCAST_TOKEN=bcf_live_abc",
  "BROADCAST_VIDEO_ID=11111111-1111-4111-8111-111111111111",
  "STEP=script",
].join("\n");

const assistant = (id: string, model: string, usage: Record<string, number>, sidechain = false) =>
  JSON.stringify({ type: "assistant", isSidechain: sidechain, message: { id, model, usage } });

const TRANSCRIPT = [
  JSON.stringify({ type: "user", message: { role: "user", content: PROMPT } }),
  // One response written as two lines (two content blocks): counted once.
  assistant("m1", "claude-opus-5-5", {
    input_tokens: 10,
    output_tokens: 100,
    cache_read_input_tokens: 1000,
    cache_creation_input_tokens: 500,
  }),
  assistant("m1", "claude-opus-5-5", {
    input_tokens: 10,
    output_tokens: 100,
    cache_read_input_tokens: 1000,
    cache_creation_input_tokens: 500,
  }),
  assistant("m2", "claude-opus-5-5", { input_tokens: 5, output_tokens: 50 }),
  // A synthetic message (no API call) is skipped.
  assistant("m3", "<synthetic>", { input_tokens: 0, output_tokens: 0 }),
  "{ partly written",
].join("\n");

const SUBAGENT = [
  JSON.stringify({ type: "user", isSidechain: true, message: { content: "BROADCAST_URL=nope" } }),
  assistant("s1", "claude-haiku-5-5", { input_tokens: 7, output_tokens: 70 }, true),
].join("\n");

describe("the usage hook", () => {
  it("finds the session's Broadcast values in its prompt", () => {
    const entries = TRANSCRIPT.split("\n").flatMap((l) => {
      try {
        return [JSON.parse(l) as unknown];
      } catch {
        return [];
      }
    });
    expect(promptValues(entries)).toEqual({
      BROADCAST_URL: "https://broadcast.example/",
      BROADCAST_TOKEN: "bcf_live_abc",
      BROADCAST_VIDEO_ID: "11111111-1111-4111-8111-111111111111",
      STEP: "script",
    });
    expect(usageByModel(entries)).toEqual([
      {
        model: "claude-opus-5-5",
        input_tokens: 15,
        output_tokens: 150,
        cache_read_tokens: 1000,
        cache_write_tokens: 500,
      },
    ]);
  });

  it("adds the subagents and builds the report", () => {
    const report = buildReport({ session_id: "sess_1", transcript_path: "/t.jsonl" }, () => [
      TRANSCRIPT,
      SUBAGENT,
    ]);
    expect(report?.url).toBe(
      "https://broadcast.example/api/factory/11111111-1111-4111-8111-111111111111/usage",
    );
    expect(report?.token).toBe("bcf_live_abc");
    expect(report?.body.step).toBe("script");
    expect(report?.body.models.map((m) => [m.model, m.output_tokens])).toEqual([
      ["claude-opus-5-5", 150],
      ["claude-haiku-5-5", 70],
    ]);
  });

  it("skips a session that isn't making a video", () => {
    const other = assistant("m1", "claude-opus-5-5", { input_tokens: 1, output_tokens: 1 });
    expect(buildReport({ session_id: "s", transcript_path: "/t.jsonl" }, () => [other])).toBeNull();
    expect(buildReport(null)).toBeNull();
  });
});

describe("parseUsageReport", () => {
  it("accepts the hook's body and adds up a repeated model", () => {
    const r = parseUsageReport({
      session_id: "sess_1",
      step: "all",
      models: [
        { model: "claude-opus-5-5", input_tokens: 1, output_tokens: 2 },
        { model: "claude-opus-5-5", input_tokens: 3, cache_read_tokens: 4 },
      ],
    });
    expect(r).toEqual({
      ok: true,
      value: {
        sessionId: "sess_1",
        step: "all",
        models: [
          {
            model: "claude-opus-5-5",
            inputTokens: 4,
            outputTokens: 2,
            cacheReadTokens: 4,
            cacheWriteTokens: 0,
          },
        ],
      },
    });
  });

  it("refuses what isn't a token count", () => {
    expect(parseUsageReport({ models: [] }).ok).toBe(false);
    expect(parseUsageReport({ session_id: "s", models: [] }).ok).toBe(false);
    expect(
      parseUsageReport({ session_id: "s", models: [{ model: "m", output_tokens: -1 }] }).ok,
    ).toBe(false);
    expect(
      parseUsageReport({ session_id: "s", models: [{ model: "m", output_tokens: 1.5 }] }).ok,
    ).toBe(false);
  });
});

describe("totals", () => {
  it("counts every token and describes the mix", () => {
    const t = { input: 40_000, output: 18_000, cacheRead: 1_000_000, cacheWrite: 100_000 };
    expect(totalTokens(t)).toBe(1_158_000);
    expect(tokenBreakdown(t, (n) => String(n))).toBe(
      "1158000 tokens: 40000 new input, 18000 output, 1100000 cached",
    );
  });
});
