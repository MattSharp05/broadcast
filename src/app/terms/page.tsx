import type { Metadata } from "next";
import styles from "../legal.module.css";

export const metadata: Metadata = { title: "Terms of service · Broadcast" };

/** Public (no sign-in): the terms TikTok's app review and Google's consent screen link to. */
export default function TermsPage() {
  return (
    <main className={styles.page}>
      <article className={styles.doc}>
        <h1>Terms of service</h1>
        <p className={styles.updated}>Last updated 1 December 2026</p>
        <p>
          Broadcast is a private publishing tool. Only its owner can sign in, and it posts only to
          accounts the owner connects and controls.
        </p>
        <h2>Use</h2>
        <p>
          The owner is responsible for the videos and captions Broadcast publishes and for following
          the rules of Instagram, TikTok and YouTube, including their community guidelines and
          disclosure of AI-generated content.
        </p>
        <h2>Platforms</h2>
        <p>
          Broadcast uses each platform&rsquo;s official API. Publishing can stop if a platform
          changes its API, limits requests or revokes access. Videos already published stay on the
          platform when an account is unlinked.
        </p>
        <h2>No warranty</h2>
        <p>Broadcast is provided as is, without any warranty.</p>
      </article>
    </main>
  );
}
