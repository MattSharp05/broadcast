"use client";

import { Microscope, RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { Toast } from "@/components/Toast";
import { compactCount, shortDate } from "@/lib/domain/format";
import {
  AGE_LABELS,
  RATE_INFO,
  RATE_KEYS,
  SNAPSHOT_AGES,
  formatRate,
  groupMedians,
  type RateKey,
  type SnapshotAge,
} from "@/lib/domain/insights";
import type { InsightRow } from "@/lib/insights/data";
import type { ReadingsRun } from "@/lib/insights/readings";
import styles from "./insights.module.css";

type GroupBy = "technique" | "structure" | "style" | "routine";

const GROUPS: readonly { id: GroupBy; label: string; column: string }[] = [
  { id: "technique", label: "Hook technique", column: "Hook technique" },
  { id: "structure", label: "Structure", column: "Structure" },
  { id: "style", label: "Style", column: "Style" },
  { id: "routine", label: "Routine", column: "Routine" },
];

const groupKey: Record<GroupBy, (r: InsightRow) => string | null> = {
  technique: (r) => r.techniqueLabel,
  structure: (r) => r.structureLabel,
  style: (r) => r.styleLabel,
  routine: (r) => r.routineName,
};

interface LastRun {
  kind: string;
  due: number;
  session_url: string | null;
  message: string | null;
  created_at: string;
}

interface InsightsViewProps {
  rows: readonly InsightRow[];
  initialAge: SnapshotAge;
  lastRun: LastRun | null;
  timezone: string;
  runReadings: () => Promise<{ ok: true; value: ReadingsRun } | { ok: false; error: string }>;
}

function RateHead({ k }: { k: RateKey }) {
  const info = RATE_INFO[k];
  return (
    <th className={styles.num} scope="col" data-rate={k}>
      {info.label}
      <small>{info.denominator}</small>
    </th>
  );
}

function runLabel(run: LastRun, timezone: string): string {
  const when = shortDate(new Date(run.created_at), timezone);
  switch (run.kind) {
    case "session":
      return `Readings session started ${when}`;
    case "fake":
      return `Readings written ${when}`;
    case "manual":
      return `Readings waiting for a pasted session since ${when}`;
    default:
      return `Readings failed ${when}`;
  }
}

function runToast(run: ReadingsRun): { message: string; tone?: "error" } {
  switch (run.kind) {
    case "none":
      return { message: "Every snapshot already has a reading." };
    case "skipped":
      return { message: "Readings already ran today." };
    case "fake":
      return { message: `Wrote ${run.written} ${run.written === 1 ? "reading" : "readings"}.` };
    case "session":
      return { message: `Started a readings session for ${run.due} snapshots.` };
    case "manual":
      return { message: run.reason, tone: "error" };
    case "error":
      return { message: run.message, tone: "error" };
  }
}

export function InsightsView({
  rows,
  initialAge,
  lastRun,
  timezone,
  runReadings,
}: InsightsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [age, setAge] = useState<SnapshotAge>(initialAge);
  const [groupBy, setGroupBy] = useState<GroupBy>("technique");
  const [pending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ message: string; tone?: "error"; id: number } | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);

  const atAge = useMemo(() => rows.filter((r) => r.age === age), [rows, age]);
  const countsByAge = useMemo(() => {
    const m = new Map<SnapshotAge, number>();
    for (const r of rows) m.set(r.age, (m.get(r.age) ?? 0) + 1);
    return m;
  }, [rows]);
  const medians = useMemo(() => groupMedians(atAge, groupKey[groupBy]), [atAge, groupBy]);
  const readings = useMemo(
    () =>
      rows
        .filter((r) => r.reading)
        .sort((a, b) => (b.reading?.createdAt ?? "").localeCompare(a.reading?.createdAt ?? "")),
    [rows],
  );
  const due = rows.filter((r) => !r.reading).length;

  const chooseAge = (a: SnapshotAge) => {
    setAge(a);
    router.replace(`${pathname}?age=${a}`, { scroll: false });
  };

  const run = () => {
    startTransition(async () => {
      const res = await runReadings();
      if (!res.ok) {
        setToast({ message: res.error, tone: "error", id: Date.now() });
        return;
      }
      setPrompt(res.value.kind === "manual" ? res.value.prompt : null);
      setToast({ ...runToast(res.value), id: Date.now() });
      router.refresh();
    });
  };

  const closeToast = useCallback(() => {
    setToast(null);
  }, []);

  return (
    <>
      <PageHeader
        title="Insights"
        stats={[
          { value: rows.length, label: rows.length === 1 ? "snapshot" : "snapshots" },
          { value: readings.length, label: readings.length === 1 ? "reading" : "readings" },
          ...(lastRun ? [{ value: "", label: runLabel(lastRun, timezone) }] : []),
        ]}
        actions={
          <Button onClick={run} disabled={pending || due === 0} data-testid="insights-run">
            <RefreshCw aria-hidden="true" className={pending ? styles.spin : undefined} />
            {due ? `Write readings now (${due})` : "Readings up to date"}
          </Button>
        }
      />
      <div className={styles.page}>
        {prompt ? (
          <section className={styles.card} data-testid="insights-prompt">
            <div className={styles.cardHead}>
              <h2>Paste this into a Claude Code session</h2>
              <p>The routines trigger isn&apos;t set up, so no session started.</p>
            </div>
            <pre className={styles.prompt}>{prompt}</pre>
          </section>
        ) : null}

        <div className={styles.filters}>
          <div className={styles.seg} role="tablist" aria-label="Age">
            {SNAPSHOT_AGES.map((a) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={a === age}
                onClick={() => {
                  chooseAge(a);
                }}
              >
                At {AGE_LABELS[a]}
                <span className={styles.count}>{countsByAge.get(a) ?? 0}</span>
              </button>
            ))}
          </div>
          <p className={styles.note}>
            Each post&apos;s numbers frozen when it reached that age. Rates use the denominator
            under each heading; n/a means a number is missing (Instagram&apos;s sync doesn&apos;t
            report watch time, skips or follows yet).
          </p>
        </div>

        <section className={styles.card} data-testid="insights-compare">
          <div className={styles.cardHead}>
            <h2>Videos at {AGE_LABELS[age]}</h2>
            <p>
              {atAge.length} {atAge.length === 1 ? "video" : "videos"}
            </p>
          </div>
          {atAge.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Video</th>
                    <th scope="col">Hook technique</th>
                    <th scope="col">Structure</th>
                    <th scope="col">Style</th>
                    <th className={styles.num} scope="col">
                      Views
                    </th>
                    <th className={styles.num} scope="col">
                      Reach
                    </th>
                    {RATE_KEYS.map((k) => (
                      <RateHead key={k} k={k} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {atAge.map((r) => (
                    <tr key={`${r.postId}:${r.age}`} data-testid="insights-row">
                      <th scope="row">
                        <div className={styles.video}>
                          {r.productionId ? (
                            <Link href={`/factory/${r.productionId}`}>{r.title}</Link>
                          ) : (
                            <span>{r.title}</span>
                          )}
                          <small>
                            @{r.handle} · {shortDate(new Date(r.publishedAt), timezone)}
                          </small>
                        </div>
                      </th>
                      <td>{r.techniqueLabel ?? <span className={styles.muted}>—</span>}</td>
                      <td>{r.structureLabel ?? <span className={styles.muted}>—</span>}</td>
                      <td>{r.styleLabel ?? <span className={styles.muted}>—</span>}</td>
                      <td className={styles.num}>
                        {r.counts.views === null ? "n/a" : compactCount(r.counts.views)}
                      </td>
                      <td className={styles.num}>
                        {r.counts.reach === null ? "n/a" : compactCount(r.counts.reach)}
                      </td>
                      {RATE_KEYS.map((k) => (
                        <td key={k} className={styles.num} data-rate={k}>
                          {formatRate(k, r.rates[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>
              <Microscope aria-hidden="true" />
              No post has reached {AGE_LABELS[age]} since snapshots began.
            </p>
          )}
        </section>

        <section className={styles.card} data-testid="insights-medians">
          <div className={styles.cardHead}>
            <h2>Medians at {AGE_LABELS[age]}</h2>
            <div className={styles.seg} role="tablist" aria-label="Group by">
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  aria-selected={g.id === groupBy}
                  onClick={() => {
                    setGroupBy(g.id);
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          {medians.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{GROUPS.find((g) => g.id === groupBy)?.column}</th>
                    <th className={styles.num} scope="col">
                      Videos
                    </th>
                    {RATE_KEYS.map((k) => (
                      <RateHead key={k} k={k} />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {medians.map((g) => (
                    <tr key={g.key} data-testid="insights-median">
                      <th scope="row">{g.key}</th>
                      <td className={styles.num}>{g.count}</td>
                      {RATE_KEYS.map((k) => (
                        <td key={k} className={styles.num}>
                          {formatRate(k, g.medians[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>No video at this age has one yet.</p>
          )}
        </section>

        <section className={styles.card} data-testid="insights-readings">
          <div className={styles.cardHead}>
            <h2>Readings</h2>
            <p>What a session saw at each age, and what might explain it. Never a cause.</p>
          </div>
          {readings.length ? (
            <ul className={styles.readings}>
              {readings.map((r) => (
                <li key={`${r.postId}:${r.age}`} data-testid="insights-reading">
                  <div className={styles.readingHead}>
                    <b>{r.title}</b>
                    <span className={styles.muted}>
                      @{r.handle} · at {AGE_LABELS[r.age]}
                    </span>
                  </div>
                  <div className={styles.readingBody}>
                    <div>
                      <h3>Observed</h3>
                      <ul>
                        {r.reading?.observed.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                    {r.reading?.hypotheses.length ? (
                      <div>
                        <h3>Hypotheses</h3>
                        <ul>
                          {r.reading.hypotheses.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>No readings yet.</p>
          )}
        </section>
      </div>
      <Toast
        message={toast?.message ?? null}
        id={toast?.id}
        tone={toast?.tone}
        onDone={closeToast}
      />
    </>
  );
}
