import Link from "next/link";
import type { TrackedAccount, TrackedRoutine, TrackedVideo } from "@/lib/db/tracking";
import {
  REVISION_SHARE_LIMIT,
  REVISION_STREAK,
  costSummary,
  costsByRoutine,
  revisionWarnings,
  shareLabel,
} from "@/lib/domain/costs";
import { usd } from "@/lib/domain/factory/budget";
import { tokenBreakdown } from "@/lib/domain/factory/usage";
import { compactCount } from "@/lib/domain/format";
import styles from "./tracking.module.css";

const full = (n: number) => n.toLocaleString("en-GB");
const avg = (n: number | null, digits = 1) =>
  n === null ? "—" : n.toLocaleString("en-GB", { maximumFractionDigits: digits });

/**
 * Cost and revisions (playbook Ch 12, ADR 0010 → Costs): for the published Factory videos in
 * view, what a video cost (Claude tokens and paid generation), how much of its making went on
 * fixes, and how many renders it took, per routine too; a warning when a routine's or account's
 * revision share stays above 30% three videos running.
 */
export function CostCard({
  videos,
  allVideos,
  routines,
  accounts,
}: {
  /** The videos in view, posted in the period. */
  videos: readonly TrackedVideo[];
  /** Every video in view (the warning looks at the newest ones, whatever the period). */
  allVideos: readonly TrackedVideo[];
  routines: readonly TrackedRoutine[];
  accounts: readonly TrackedAccount[];
}) {
  const s = costSummary(videos);
  const rows = costsByRoutine(videos);
  const warnings = revisionWarnings(allVideos);
  const routineName = (id: string | null) =>
    id === null ? "Not from a routine" : (routines.find((r) => r.id === id)?.name ?? "A routine");
  const accountName = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    return a ? `@${a.handle}` : "An account";
  };
  return (
    <section className={styles.card} aria-label="Cost and revisions" data-testid="costs">
      <header className={styles.cardHead}>
        <div>
          <h2>Cost and revisions</h2>
          <p>
            What each published Factory video cost, how much of its making went on fixes (redos,
            retries and revisions over all step time) and how many renders it took.
          </p>
        </div>
      </header>
      {warnings.map((w) => (
        <p
          key={`${w.by}:${w.id}`}
          className={styles.costWarning}
          role="status"
          data-testid="revision-warning"
        >
          {w.by === "routine" ? routineName(w.id) : accountName(w.id)}: more than{" "}
          {Math.round(REVISION_SHARE_LIMIT * 100)}% of the time went on fixes for the last{" "}
          {w.streak} videos ({w.shares.map((x) => shareLabel(x)).join(", ")}). Look at what keeps
          failing in their reports.
        </p>
      ))}
      {s.videos > 0 ? (
        <>
          <dl className={styles.totals} data-testid="cost-totals">
            <div>
              <dt>Cost a video</dt>
              <dd data-testid="cost-per-video">
                {s.spendPerVideo === null ? "—" : usd(s.spendPerVideo)}
              </dd>
              <small title={tokenBreakdown(s.tokens, full)}>
                {s.tokensPerVideo === null
                  ? "no token counts"
                  : `+ ${compactCount(Math.round(s.tokensPerVideo))} Claude tokens`}
              </small>
            </div>
            <div>
              <dt>Paid generation</dt>
              <dd>{usd(s.spendUsd)}</dd>
              <small>
                {s.videos} published {s.videos === 1 ? "video" : "videos"}
              </small>
            </div>
            <div>
              <dt>Time on fixes</dt>
              <dd data-testid="revision-share">{shareLabel(s.revisionShare)}</dd>
              <small>of all step time</small>
            </div>
            <div>
              <dt>Renders a video</dt>
              <dd data-testid="renders-per-video">{avg(s.rendersPerVideo)}</dd>
              <small>{s.renderAttempts} in all</small>
            </div>
          </dl>
          <div className={styles.tableWrap}>
            <table className={styles.table} data-testid="costs-by-routine">
              <thead>
                <tr>
                  <th scope="col">Routine</th>
                  <th scope="col" className={styles.num}>
                    Videos
                  </th>
                  <th scope="col" className={styles.num}>
                    Cost a video
                  </th>
                  <th scope="col" className={styles.num}>
                    Tokens a video
                  </th>
                  <th scope="col" className={styles.num}>
                    Time on fixes
                  </th>
                  <th scope="col" className={styles.num}>
                    Renders a video
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.routineId ?? "none"}>
                    <th scope="row">
                      {r.routineId ? (
                        <Link href={`/routines/${r.routineId}`}>{routineName(r.routineId)}</Link>
                      ) : (
                        routineName(null)
                      )}
                    </th>
                    <td className={styles.num}>{r.videos}</td>
                    <td className={styles.num}>
                      {r.spendPerVideo === null ? "—" : usd(r.spendPerVideo)}
                    </td>
                    <td className={styles.num}>
                      {r.tokensPerVideo === null ? "—" : compactCount(Math.round(r.tokensPerVideo))}
                    </td>
                    <td className={styles.num}>{shareLabel(r.revisionShare)}</td>
                    <td className={styles.num}>{avg(r.rendersPerVideo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className={styles.foot} data-testid="costs-empty">
          No published Factory videos in view yet. Costs appear once a video made in the Content
          Factory is posted.
        </p>
      )}
      <p className={styles.foot}>
        The warning shows when a routine&apos;s or account&apos;s last {REVISION_STREAK} videos each
        spent more than {Math.round(REVISION_SHARE_LIMIT * 100)}% of their time on fixes.
      </p>
    </section>
  );
}
