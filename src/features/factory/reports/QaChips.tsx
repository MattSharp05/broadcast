import type { QaSummary } from "@/lib/domain/factory/reports";
import styles from "./reports.module.css";

/**
 * Pass / warn / fail counts of a version's measured checks (playbook Ch 2), coloured by state.
 * Nothing when the version carries no checks.
 */
export function QaChips({
  summary,
  visual,
}: {
  summary: QaSummary | null;
  visual?: { total: number; max: number; passed: boolean } | null;
}) {
  if (!summary && !visual) return null;
  return (
    <span className={styles.chips} data-testid="qa-chips">
      {summary ? (
        <>
          <span className={styles.chip} data-tone="good" title="Checks that pass">
            {summary.pass} pass
          </span>
          {summary.warn ? (
            <span className={styles.chip} data-tone="warn" title="Checks with a warning">
              {summary.warn} warn
            </span>
          ) : null}
          {summary.fail ? (
            <span className={styles.chip} data-tone="bad" title="Checks that fail">
              {summary.fail} fail
            </span>
          ) : null}
        </>
      ) : null}
      {visual ? (
        <span
          className={styles.chip}
          data-tone={visual.passed ? "good" : "bad"}
          title="The visual reviewer's score (passes at 12 of 14, no criterion at 0)"
          data-testid="visual-chip"
        >
          Visual {visual.total}/{visual.max}
        </span>
      ) : null}
    </span>
  );
}
