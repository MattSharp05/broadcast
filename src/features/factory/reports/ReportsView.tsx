import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { StatusDot } from "@/components/StatusDot";
import type { ReportsData, VersionReportView } from "@/lib/db/reports-page";
import { shareLabel } from "@/lib/domain/costs";
import { usd } from "@/lib/domain/factory/budget";
import {
  QA_CATEGORY_LABELS,
  VISUAL_CRITERIA,
  VISUAL_LABELS,
  visualScoreDisagreement,
  durationLabel,
} from "@/lib/domain/factory/reports";
import { tokenBreakdown, totalTokens } from "@/lib/domain/factory/usage";
import { compactCount } from "@/lib/domain/format";
import { STATUS_TONE, STATUS_WORD } from "../status";
import { QaChips } from "./QaChips";
import { ReportSection } from "./ReportSection";
import styles from "./reports.module.css";

/**
 * A video's reports (BC-55; playbook Ch 6 "the reports open from the video", Ch 8 review stills,
 * Ch 9 the visual rubric): checks per version, review stills, the revision log and the cost.
 * Snapshots and readings are empty slots the Insights work fills in (add the body in
 * REPORT_SECTIONS).
 */

interface SectionDef {
  id: string;
  title: string;
  description?: string;
  /** A message when there is nothing to show yet; null when the body renders. */
  empty: (d: ReportsData) => string | null;
  body?: (d: ReportsData) => ReactNode;
}

export const REPORT_SECTIONS: readonly SectionDef[] = [
  {
    id: "checks",
    title: "Checks per version",
    description:
      "What each render's measured checks found, grouped by kind with failing ones first, the visual reviewer's score and the session's own review.",
    empty: (d) =>
      d.versions.length
        ? null
        : "No versions yet. Each render's checks appear here once it arrives.",
    body: (d) => (
      <div className={styles.versions}>
        {d.versions.map((v, i) => (
          <VersionChecks key={v.id} v={v} open={i === 0} />
        ))}
      </div>
    ),
  },
  {
    id: "stills",
    title: "Review stills",
    description: "The frames the session reviewed, and its contact sheet, per version.",
    empty: (d) =>
      d.versions.some((v) => v.stills.length || v.contactSheetUrl)
        ? null
        : "No review stills were uploaded with the versions.",
    body: (d) => (
      <div className={styles.versions}>
        {d.versions
          .filter((v) => v.stills.length || v.contactSheetUrl)
          .map((v) => (
            <div key={v.id} className={styles.stillsBlock} data-version={v.number}>
              <h3>v{v.number}</h3>
              <ul className={styles.stills}>
                {v.stills.map((s, i) => (
                  <li key={i}>
                    {s.url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs
                      <img src={s.url} alt={s.caption || `Still ${i + 1}`} loading="lazy" />
                    ) : (
                      <span className={styles.gone}>Gone</span>
                    )}
                    <span className={styles.meta}>
                      {s.caption}
                      {s.tS !== null && s.caption !== `${s.tS} s` ? ` · ${s.tS} s` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {v.contactSheetUrl ? (
                <figure className={styles.sheet}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URL */}
                  <img
                    src={v.contactSheetUrl}
                    alt={`Contact sheet of v${v.number}`}
                    loading="lazy"
                  />
                  <figcaption className={styles.meta}>Contact sheet</figcaption>
                </figure>
              ) : null}
            </div>
          ))}
      </div>
    ),
  },
  {
    id: "revisions",
    title: "Revision log",
    description:
      "How the video was made and fixed: every step run, redo and routine retry, Matthew's reworks, failing checks, and what the session counted.",
    empty: (d) => (d.log.length ? null : "Nothing logged yet."),
    body: (d) => (
      <ol className={styles.log}>
        {d.log.map((e, i) => (
          <li key={i} data-kind={e.kind} data-bad={e.bad ? "" : undefined}>
            <span className={styles.logWhen}>{e.when}</span>
            <span className={styles.logBody}>
              <span className={styles.logTitle}>{e.title}</span>
              {e.detail ? <span className={styles.meta}>{e.detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    ),
  },
  {
    id: "cost",
    title: "Cost",
    description: "Claude tokens and paid generation, and how much of the making went on fixes.",
    empty: () => null,
    body: (d) => (
      <dl className={styles.totals} data-testid="report-cost-totals">
        <div>
          <dt>Claude tokens</dt>
          <dd
            title={
              d.cost.tokens
                ? tokenBreakdown(d.cost.tokens, (n) => n.toLocaleString("en-GB"))
                : undefined
            }
          >
            {d.cost.tokens ? compactCount(totalTokens(d.cost.tokens)) : "—"}
          </dd>
        </div>
        <div>
          <dt>Paid generation</dt>
          <dd>{usd(d.cost.spendUsd)}</dd>
        </div>
        <div>
          <dt>Renders</dt>
          <dd>{d.cost.renderAttempts}</dd>
        </div>
        <div>
          <dt>Time on fixes</dt>
          <dd data-testid="report-revision-share">{shareLabel(d.cost.revisionShare)}</dd>
          <small>
            {d.cost.totalSeconds > 0
              ? `${durationLabel(d.cost.fixSeconds)} of ${durationLabel(d.cost.totalSeconds)}`
              : "no timed runs"}
          </small>
        </div>
      </dl>
    ),
  },
  {
    id: "snapshots",
    title: "Snapshots",
    description: "The post's stats frozen at 24 h, 72 h, 7 days and 28 days.",
    empty: () => "Coming with Insights: snapshots appear here once the post has them.",
  },
  {
    id: "readings",
    title: "Readings",
    description: "What was observed at each snapshot, and the hypotheses it suggests.",
    empty: () => "Coming with Insights: readings appear here once a session writes them.",
  },
];

export function ReportsView({ data }: { data: ReportsData }) {
  const v = data.video;
  return (
    <>
      <PageHeader
        title={`Reports: ${v.title}`}
        stats={[
          {
            value: (
              <StatusDot tone={v.posted ? "good" : (STATUS_TONE[v.status] ?? "neutral")}>
                {v.posted ? "Posted" : (STATUS_WORD[v.status] ?? v.status)}
              </StatusDot>
            ),
            label: "",
          },
          {
            value: data.versions.length,
            label: data.versions.length === 1 ? "version" : "versions",
          },
          ...(v.handle ? [{ value: `@${v.handle}`, label: "" }] : []),
        ]}
        actions={
          <ButtonLink href={`/factory/${v.id}`} variant="ghost">
            <ArrowLeft aria-hidden="true" />
            Back to the video
          </ButtonLink>
        }
      />
      <div className={styles.page}>
        {v.routine ? (
          <p className={styles.help} data-testid="report-routine">
            Made by the routine <Link href={`/routines/${v.routine.id}`}>{v.routine.name}</Link>
            {v.slot ? (
              <>
                {" "}
                · slot{" "}
                <StatusDot
                  tone={
                    v.slot.status === "skipped" || v.slot.status === "failed" ? "bad" : "neutral"
                  }
                >
                  {v.slot.label}
                </StatusDot>
                {v.slot.message ? (
                  <span data-testid="report-slot-message">: {v.slot.message}</span>
                ) : null}
              </>
            ) : null}
          </p>
        ) : null}
        {REPORT_SECTIONS.map((s) => {
          const empty = s.empty(data);
          return (
            <ReportSection
              key={s.id}
              id={s.id}
              title={s.title}
              description={s.description}
              empty={empty ?? (s.body ? null : "Nothing here yet.")}
            >
              {s.body?.(data)}
            </ReportSection>
          );
        })}
      </div>
    </>
  );
}

function VersionChecks({ v, open }: { v: VersionReportView; open: boolean }) {
  return (
    <details className={styles.version} open={open} data-version={v.number}>
      <summary>
        <strong>v{v.number}</strong>
        <span className={styles.meta}>
          {v.when}, {v.madeBy === "revise" ? "revised" : v.madeBy} · {v.gitSha}
        </span>
        <QaChips
          summary={v.summary}
          visual={
            v.visualScore
              ? { total: v.visualScore.total, max: v.visualScore.max, passed: v.visualScore.passed }
              : null
          }
        />
      </summary>
      {v.intent ? <p className={styles.help}>{v.intent}</p> : null}
      {v.qa ? (
        v.qa.length ? (
          <div className={styles.groups}>
            {v.qa.map((g) => (
              <div key={g.category} className={styles.group} data-category={g.category}>
                <h3>
                  <StatusDot
                    tone={g.worst === "fail" ? "bad" : g.worst === "warn" ? "warn" : "good"}
                  >
                    {QA_CATEGORY_LABELS[g.category]}
                  </StatusDot>
                </h3>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Check</th>
                      <th scope="col">Result</th>
                      <th scope="col">Measured</th>
                      <th scope="col">Limit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.records.map((r) => (
                      <tr key={r.id} data-status={r.status} data-check={r.id}>
                        <td>
                          {r.id}
                          {r.note ? <span className={styles.note}>{r.note}</span> : null}
                        </td>
                        <td>
                          <span
                            className={styles.chip}
                            data-tone={
                              r.status === "fail" ? "bad" : r.status === "warn" ? "warn" : "good"
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className={styles.num}>{r.measured || "—"}</td>
                        <td className={styles.num}>{r.threshold || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>The session sent an empty list of checks.</p>
        )
      ) : (
        <p className={styles.empty}>No measured checks came with this version.</p>
      )}
      {v.visualScore ? (
        <div className={styles.group} data-testid="visual-score">
          <h3>
            <StatusDot tone={v.visualScore.passed ? "good" : "bad"}>
              Visual review: {v.visualScore.total} of {v.visualScore.max}
              {v.visualScore.passed ? ", passed" : ", not passed"}
            </StatusDot>
          </h3>
          {visualScoreDisagreement(v.visualScore) ? (
            <p className={styles.empty} data-testid="visual-disagrees">
              {visualScoreDisagreement(v.visualScore)}
            </p>
          ) : null}
          <ul className={styles.rubric}>
            {VISUAL_CRITERIA.map((c) => (
              <li key={c} data-score={v.visualScore?.scores[c] ?? ""}>
                <span>{VISUAL_LABELS[c]}</span>
                <b className={styles.num}>{v.visualScore?.scores[c] ?? "—"}</b>
              </li>
            ))}
          </ul>
          {v.visualScore.notes.length ? (
            <ul className={styles.notes}>
              {v.visualScore.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {v.selfReview ? (
        <div className={styles.group} data-testid="self-review">
          <h3>
            <StatusDot tone={v.selfReview.passed ? "good" : "bad"}>
              Self-review: {v.selfReview.passed ? "passed" : "not passed"}
            </StatusDot>
          </h3>
          {v.selfReview.notes.length ? (
            <ul className={styles.notes}>
              {v.selfReview.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>No notes.</p>
          )}
        </div>
      ) : null}
    </details>
  );
}
