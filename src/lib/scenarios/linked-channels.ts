import { stableUuid } from "@/lib/hash";
import { FAKE_PERMALINK_BASE, fakeUserId } from "@/lib/providers/fake";
import { dueSeed } from "./publish-due-now";
import type { Scenario } from "./types";

const NAME = "linked-channels";
/** The Sandbox channel's handle; the e2e spec and QA look for it. */
export const CHANNEL_HANDLE = "linked.channel";

/**
 * ADR 0010 in the Sandbox: the publish-due-now account with a linked channel (a fake one: real
 * TikTok and YouTube channels are linked in Live). Run tick now on /dev: the first tick adds the
 * due post's copy on the channel ("Also posting to…"), the next ones publish both.
 */
export const linkedChannels: Scenario = {
  name: NAME,
  description:
    "An account with a linked channel and a post due now. Run tick now three times on /dev: the post goes out on the account and on its channel.",
  build: ({ now }) => {
    const seed = dueSeed({
      name: NAME,
      handle: "linked.account",
      now,
      description: "Every video also posts to its linked channel.",
    });
    const parent = seed.accounts[0];
    if (!parent?.id) throw new Error("linked-channels: no account");
    const channelId = stableUuid(NAME, "channel");
    seed.accounts.push({
      id: channelId,
      brand_id: parent.brand_id,
      parent_account_id: parent.id,
      platform: "fake",
      platform_user_id: fakeUserId(CHANNEL_HANDLE),
      handle: CHANNEL_HANDLE,
      profile_url: `${FAKE_PERMALINK_BASE}/${CHANNEL_HANDLE}`,
      description: "",
      tags: [],
      slots: [],
      status: "ready",
      followers: 300,
    });
    seed.fakeAccounts.push({
      account_id: channelId,
      ready_after_checks: 1,
      failure_mode: null,
      failures_left: null,
    });
    return seed;
  },
};
