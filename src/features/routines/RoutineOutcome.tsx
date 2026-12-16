"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { StatusDot, type StatusTone } from "@/components/StatusDot";
import { whenLabel } from "@/lib/domain/format";
import {
  NOT_POSTED_HELP,
  NOT_POSTED_STATUSES,
  SLOT_STATUS_LABELS,
  eventLabel,
  outcomeLine,
  routineStatusLabel,
  slotStatusLabel,
  type RoutineEvent,
} from "@/lib/domain/routines";
import type { RoutineDetail, SlotView } from "@/lib/routines/page";
import styles from "./routines.module.css";
import { SLOT_TONES } from "./tones";

/** How many entries the activity log shows before "Show all". */
const ACTIVITY_SHOWN = 15;

/**
 * "What happened" on a routine's page: how it went in a line, every video that didn't post with
 * its reason and history, and the builder's errors. Then the routine's activity, newest first.
 */
export function RoutineOutcome({
  detail,
  timezone,
  now,
}: {
  detail: RoutineDetail;
  timezone: string;
  now: Date;
}) {
  const { slots, counts, events } = detail;
  const notPosted = slots.filter((s) => NOT_POSTED_STATUSES.includes(s.status));
  const errors = events.filter((e) => e.kind === "error");
  const bySlot = historyBySlot(events);

  return (
    <section className={styles.section} aria-labelledby="outcome-h" data-testid="routine-outcome">
      <div className={styles.sectionHead}>
        <h2 id="outcome-h">What happened</h2>
      </div>
      <p className={styles.outcome} data-testid="routine-outcome-line">
        {outcomeLine(counts, slots.length)}
      </p>

      {notPosted.length === 0 && errors.length === 0 ? (
        <p className={styles.help}>
          Nothing has gone wrong so far: no video was skipped, missed or failed.
        </p>
      ) : null}

      {NOT_POSTED_STATUSES.map((status) => {
        const group = notPosted.filter((s) => s.status === status);
        if (!group.length) return null;
        return (
          <div key={status} className={styles.group} data-testid={`not-posted-${status}`}>
            <h3>
              <StatusDot tone={SLOT_TONES[status]}>
                {group.length} {SLOT_STATUS_LABELS[status].toLowerCase()}
              </StatusDot>
            </h3>
            <p className={styles.help}>{NOT_POSTED_HELP[status as keyof typeof NOT_POSTED_HELP]}</p>
            <ul className={styles.outcomeList}>
              {group.map((s) => (
                <NotPostedItem
                  key={s.id}
                  slot={s}
                  history={bySlot.get(s.id) ?? []}
                  timezone={timezone}
                  now={now}
                />
              ))}
            </ul>
          </div>
        );
      })}

      {errors.length ? (
        <div className={styles.group} data-testid="routine-errors">
          <h3>
            <StatusDot tone="bad">
              {errors.length} {errors.length === 1 ? "error" : "errors"}
            </StatusDot>
          </h3>
          <p className={styles.help}>
            The builder hit these while running the routine and tried again on the next tick.
          </p>
          <ul className={styles.outcomeList}>
            {errors
              .slice(-5)
              .reverse()
              .map((e) => (
                <li key={e.id}>
                  <span className={styles.when}>{whenLabel(new Date(e.at), now, timezone)}</span>
                  <span>
                    {e.slotId ? `${slotName(slots, e.slotId)}: ` : ""}
                    {e.message}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      <Activity events={events} slots={slots} timezone={timezone} now={now} />
    </section>
  );
}

function NotPostedItem({
  slot: s,
  history,
  timezone,
  now,
}: {
  slot: SlotView;
  history: RoutineEvent[];
  timezone: string;
  now: Date;
}) {
  return (
    <li data-testid="not-posted-slot">
      <span className={styles.when}>{whenLabel(new Date(s.postAt), now, timezone)}</span>
      <div className={styles.grow}>
        <div className={styles.title}>
          {s.productionId ? (
            <Link href={`/factory/${s.productionId}`}>{s.title || "Untitled"}</Link>
          ) : (
            s.title || <span className={styles.muted}>Not planned</span>
          )}{" "}
          <span className={styles.muted}>{s.account}</span>
        </div>
        <div className={styles.reason}>{s.message ?? "No reason was recorded."}</div>
        <div className={styles.row}>
          {s.productionId ? (
            <Link className={styles.link} href={`/factory/${s.productionId}/reports`}>
              See its reports
            </Link>
          ) : (
            <span className={styles.muted}>No video was made.</span>
          )}
        </div>
        {history.length ? <SlotHistory events={history} timezone={timezone} now={now} /> : null}
      </div>
    </li>
  );
}

/** A slot's history as a disclosure: every status and reason it went through, oldest first. */
export function SlotHistory({
  events,
  timezone,
  now,
}: {
  events: RoutineEvent[];
  timezone: string;
  now: Date;
}) {
  return (
    <details className={styles.history} data-testid="slot-history">
      <summary>
        History ({events.length} {events.length === 1 ? "step" : "steps"})
      </summary>
      <ol>
        {events.map((e) => (
          <li key={e.id} data-kind={e.kind}>
            <span className={styles.when}>{whenLabel(new Date(e.at), now, timezone)}</span>
            <span>{eventLabel(e)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Every event of the routine, newest first. */
function Activity({
  events,
  slots,
  timezone,
  now,
}: {
  events: RoutineEvent[];
  slots: SlotView[];
  timezone: string;
  now: Date;
}) {
  const [all, setAll] = useState(false);
  if (!events.length) return null;
  const newest = [...events].reverse();
  const shown = all ? newest : newest.slice(0, ACTIVITY_SHOWN);
  return (
    <div className={styles.group} data-testid="routine-activity">
      <h3>Activity</h3>
      <ol className={styles.activity}>
        {shown.map((e) => (
          <li key={e.id} data-kind={e.kind}>
            <span className={styles.when}>{whenLabel(new Date(e.at), now, timezone)}</span>
            {e.kind === "slot" && e.status ? (
              <StatusDot tone={slotTone(e.status)}>{slotStatusLabel(e.status)}</StatusDot>
            ) : e.kind === "error" ? (
              <StatusDot tone="bad">Error</StatusDot>
            ) : (
              <StatusDot tone="neutral">Routine</StatusDot>
            )}
            <span className={styles.grow}>
              {e.slotId ? <b>{slotName(slots, e.slotId)}</b> : null}
              {e.slotId && (e.message || e.kind === "routine") ? " · " : ""}
              {e.kind === "routine"
                ? [routineStatusLabel(e.status), e.message].filter(Boolean).join(": ")
                : (e.message ?? "")}
            </span>
          </li>
        ))}
      </ol>
      {newest.length > ACTIVITY_SHOWN ? (
        <div>
          <Button
            variant="ghost"
            onClick={() => {
              setAll((v) => !v);
            }}
          >
            {all ? "Show fewer" : `Show all ${newest.length}`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Each slot's events, oldest first. */
export function historyBySlot(events: readonly RoutineEvent[]): Map<string, RoutineEvent[]> {
  const out = new Map<string, RoutineEvent[]>();
  for (const e of events) {
    if (!e.slotId) continue;
    const list = out.get(e.slotId) ?? [];
    list.push(e);
    out.set(e.slotId, list);
  }
  return out;
}

function slotTone(status: string) {
  const tones: Partial<Record<string, StatusTone>> = SLOT_TONES;
  return tones[status] ?? "neutral";
}

function slotName(slots: readonly SlotView[], id: string): string {
  const s = slots.find((x) => x.id === id);
  if (!s) return "A slot";
  return `${s.title || `Slot ${s.position}`} (${s.account})`;
}
