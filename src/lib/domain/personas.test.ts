import { describe, expect, it } from "vitest";
import { personaConflict, personaMessage } from "./personas";

const maya = { accountId: "a1", handle: "maya.explains", avatar: true };
const leo = { accountId: "a2", handle: "leo.builds", avatar: true };
const cj = { accountId: "a3", handle: "codingjourney", avatar: false };
const trip = { accountId: "a4", handle: "trip.app", avatar: false };

describe("one render, one persona (BC-61)", () => {
  it("refuses one render on two avatar accounts, now or with an earlier post", () => {
    expect(personaConflict({ targets: [maya, leo], existing: [] })).toEqual([
      "maya.explains",
      "leo.builds",
    ]);
    expect(personaConflict({ targets: [leo], existing: [maya] })).toEqual([
      "maya.explains",
      "leo.builds",
    ]);
  });

  it("allows one avatar account, again on the same account, and any accounts without one", () => {
    expect(personaConflict({ targets: [maya, cj, trip], existing: [] })).toBeNull();
    expect(personaConflict({ targets: [maya], existing: [maya, cj] })).toBeNull();
    expect(personaConflict({ targets: [cj, trip], existing: [] })).toBeNull();
    // Adding a non-avatar account to a render already on two avatars isn't this request's doing.
    expect(personaConflict({ targets: [cj], existing: [maya, leo] })).toBeNull();
  });

  it("names the accounts in the refusal", () => {
    expect(personaMessage(["maya.explains", "leo.builds"])).toMatch(
      /^One render goes to one avatar account: .*@maya\.explains and @leo\.builds/,
    );
  });
});
