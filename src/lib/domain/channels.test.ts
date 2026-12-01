import { describe, expect, it } from "vitest";
import { mirrorsFor, platformLabel, type Channel, type MirrorSource } from "./channels";

const NOW = new Date("2026-12-01T18:00:00Z");
const post: MirrorSource = {
  id: "p-1",
  workspaceId: "w-1",
  mediaId: "m-1",
  caption: "Learn Rust #rust",
  isAiGenerated: true,
  tags: ["Trip"],
  parentPostId: null,
  status: "queued",
};
const tiktok: Channel = { id: "c-tt", platform: "tiktok", handle: "cj", status: "ready" };
const youtube: Channel = { id: "c-yt", platform: "youtube", handle: "cj", status: "ready" };

describe("mirrorsFor", () => {
  it("one pinned post per ready channel, now, with the same video, caption and tags", () => {
    const { rows, skipped } = mirrorsFor(post, [tiktok, youtube], NOW);
    expect(skipped).toEqual([]);
    expect(rows).toEqual([
      {
        workspace_id: "w-1",
        account_id: "c-tt",
        media_id: "m-1",
        caption: "Learn Rust #rust",
        is_ai_generated: true,
        tags: ["Trip"],
        timing: "pinned",
        scheduled_at: NOW.toISOString(),
        status: "queued",
        parent_post_id: "p-1",
      },
      expect.objectContaining({ account_id: "c-yt", parent_post_id: "p-1" }),
    ]);
  });

  it("skips channels that need attention", () => {
    const broken = { ...youtube, status: "needs_attention" as const };
    const { rows, skipped } = mirrorsFor(post, [tiktok, broken], NOW);
    expect(rows.map((r) => r.account_id)).toEqual(["c-tt"]);
    expect(skipped).toEqual([broken]);
  });

  it("never mirrors a mirror, or a post that isn't going out", () => {
    expect(mirrorsFor({ ...post, parentPostId: "p-0" }, [tiktok], NOW).rows).toEqual([]);
    for (const status of ["removed", "failed", "published", "paused"]) {
      expect(mirrorsFor({ ...post, status }, [tiktok], NOW).rows).toEqual([]);
    }
    expect(mirrorsFor({ ...post, status: "publishing" }, [tiktok], NOW).rows).toHaveLength(1);
  });

  it("names platforms", () => {
    expect([platformLabel("tiktok"), platformLabel("youtube"), platformLabel("instagram")]).toEqual(
      ["TikTok", "YouTube", "Instagram"],
    );
  });
});
