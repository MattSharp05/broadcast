import { describe, expect, it } from "vitest";
import { parseRoutineRequest } from "./routine-request";
import { ANY_POST, layoutSlots, parseConfig } from "./routines";

const NOW = new Date("2026-11-05T12:00:00Z");
const template = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Teasers",
  config: parseConfig({ voices: ["v1"], rules: "Short." }),
};
const ctx = {
  now: NOW,
  timezone: "Europe/London",
  choices: {
    styles: ["handmade-2d", "luminous-3d"],
    voices: ["v1", "v2"],
    music: ["m1"],
    templates: [template],
  },
};
const ask = (body: Record<string, unknown>) => parseRoutineRequest(body, ctx);
const base = { accounts: ["@codingjourney"], posts_per_day: 5, days: 5 };
const value = (body: Record<string, unknown>) => {
  const r = ask(body);
  if (!r.ok) throw new Error(r.problems.join(" "));
  return r.value;
};
const problems = (body: Record<string, unknown>) => {
  const r = ask(body);
  return r.ok ? [] : r.problems;
};

describe("parseRoutineRequest", () => {
  it('"post 5 times a day for the next 5 days" is 25 posts from now', () => {
    const v = value(base);
    expect(v).toMatchObject({
      name: "5 a day on @codingjourney",
      accounts: [{ kind: "handle", handle: "codingjourney" }],
      startsAt: NOW,
      endsAt: new Date("2026-11-10T12:00:00Z"),
      windowStart: "09:00",
      windowEnd: "21:00",
      leadMinutes: 180,
      approval: "auto",
      dryRun: false,
    });
    expect(v.config.pattern).toEqual([]);
    expect(layoutSlots({ ...v, timezone: ctx.timezone, accountIds: ["a"] })).toHaveLength(25);
  });

  it("reads a rule per post of the day", () => {
    const v = value({
      ...base,
      posts: [{ look: "3d" }, { look: "2d", styles: ["handmade-2d"] }, { format: "carousel" }],
    });
    expect(v.config.pattern).toEqual([
      { ...ANY_POST, look: "3d" },
      { ...ANY_POST, look: "2d", styles: ["handmade-2d"] },
      { ...ANY_POST, format: "carousel" },
    ]);
  });

  it("starts from a template by name; what's sent wins", () => {
    const v = value({ ...base, template: "teasers", voices: ["v2"] });
    expect(v.templateId).toBe(template.id);
    expect(v.config).toMatchObject({ rules: "Short.", voices: ["v2"] });
  });

  it("takes local start and end times", () => {
    const v = value({
      accounts: ["a.b"],
      posts_per_day: 1,
      starts_at: "2026-11-08T09:00",
      ends_at: "2026-11-10T09:00",
    });
    expect(v.startsAt.toISOString()).toBe("2026-11-08T09:00:00.000Z");
    expect(v.endsAt.toISOString()).toBe("2026-11-10T09:00:00.000Z");
  });

  it.each([
    ["no account", { ...base, accounts: [] }, /accounts/],
    ["no cadence", { accounts: ["a"], days: 5 }, /posts_per_day/],
    ["no length", { accounts: ["a"], posts_per_day: 5 }, /days/],
    ["both lengths", { ...base, ends_at: "2026-11-10T09:00" }, /not both/],
    ["too many posts", { ...base, posts_per_day: 500 }, /posts_per_day/],
    ["a start in the past", { ...base, starts_at: "2026-11-01T09:00" }, /passed/],
    ["more rules than posts", { ...base, posts_per_day: 1, posts: [{}, {}] }, /2 rules/],
    ["an unknown look", { ...base, posts: [{ look: "4d" }] }, /look/],
    ["an unknown style", { ...base, posts: [{ styles: ["x"] }] }, /Unknown/],
    [
      "a style of the other look",
      { ...base, posts: [{ look: "3d", styles: ["handmade-2d"] }] },
      /isn't 3D/,
    ],
    ["an unknown rule field", { ...base, posts: [{ kind: "3d" }] }, /kind/],
    ["an unknown field", { ...base, postsPerDay: 5 }, /isn't a field/],
    ["an unknown template", { ...base, template: "x" }, /Teasers/],
    ["an unknown voice", { ...base, voices: ["zz"] }, /zz/],
    ["an avatar", { ...base, use_avatar: true }, /cost money/],
    ["a budget", { ...base, budget_usd: 50 }, /cost money/],
    ["approving itself", { ...base, approval: "approved" }, /approval/],
  ])("refuses %s", (_, body, message) => {
    expect(problems(body).join(" ")).toMatch(message);
  });

  it("answers with every problem at once", () => {
    expect(problems({ accounts: [], posts_per_day: 0, voices: ["zz"] }).length).toBeGreaterThan(3);
  });
});
