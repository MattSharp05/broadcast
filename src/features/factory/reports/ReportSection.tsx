import type { ReactNode } from "react";
import styles from "./reports.module.css";

/**
 * One section of a video's reports page. Sections are listed in ReportsView's REPORT_SECTIONS:
 * a later feature (Insights snapshots and readings) fills its own slot by giving it a body.
 */
export function ReportSection({
  id,
  title,
  description,
  empty,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  /** Shown instead of the body when there is nothing to show yet. */
  empty?: string | null;
  children?: ReactNode;
}) {
  return (
    <section className={styles.section} aria-labelledby={`${id}-h`} data-testid={`report-${id}`}>
      <header className={styles.sectionHead}>
        <h2 id={`${id}-h`}>{title}</h2>
        {description ? <p className={styles.help}>{description}</p> : null}
      </header>
      {empty ? (
        <p className={styles.empty} data-testid={`report-${id}-empty`}>
          {empty}
        </p>
      ) : (
        children
      )}
    </section>
  );
}
