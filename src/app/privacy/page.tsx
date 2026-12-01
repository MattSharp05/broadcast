import type { Metadata } from "next";
import styles from "../legal.module.css";

export const metadata: Metadata = { title: "Privacy policy · Broadcast" };

/**
 * Public (no sign-in): the privacy policy TikTok's app review and Google's OAuth consent screen
 * link to (ADR 0010, docs/setup-tiktok-youtube.md).
 */
export default function PrivacyPage() {
  return (
    <main className={styles.page}>
      <article className={styles.doc}>
        <h1>Privacy policy</h1>
        <p className={styles.updated}>Last updated 1 December 2026</p>
        <p>
          Broadcast is a private tool its owner uses to publish their own short videos to their own
          Instagram, TikTok and YouTube accounts. It has no other users and no sign-up.
        </p>
        <h2>What Broadcast reads</h2>
        <p>
          When the owner connects an account, Broadcast receives an access token from the platform
          and reads the account&rsquo;s id, username, profile picture and follower count, and the
          views, likes, comments and shares of the videos it published. It uses them only to publish
          the owner&rsquo;s scheduled videos and show their statistics to the owner.
        </p>
        <h2>How it is stored</h2>
        <p>
          Access and refresh tokens are encrypted on the server and never sent to a browser.
          Passwords are never stored. Data is kept in a private database and is not sold, shared or
          used for advertising.
        </p>
        <h2>Removing access</h2>
        <p>
          Unlinking an account in Broadcast deletes its tokens and post history. Access can also be
          revoked at any time in the platform&rsquo;s own settings (TikTok: Settings → Security →
          Manage app permissions; Google: myaccount.google.com → Security → Third-party connections;
          Instagram: Settings → Apps and websites).
        </p>
        <h2>Contact</h2>
        <p>Questions about this policy go to the owner of this Broadcast installation.</p>
      </article>
    </main>
  );
}
