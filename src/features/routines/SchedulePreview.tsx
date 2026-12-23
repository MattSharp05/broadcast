import { dayLabel, hm, sameLocalDay, whenLabel } from "@/lib/domain/format";
import { ruleFor, ruleLabel, type PlannedSlot, type RoutineConfig } from "@/lib/domain/routines";
import styles from "./routines.module.css";

/** Every post the routine will make, before it is saved: when it posts, when its making starts. */
export function SchedulePreview({
  slots,
  config,
  accounts,
  styleOptions,
  now,
  timezone,
}: {
  slots: readonly PlannedSlot[];
  config: RoutineConfig;
  accounts: { id: string; handle: string }[];
  styleOptions: { key: string; label: string }[];
  now: Date;
  timezone: string;
}) {
  const handle = new Map(accounts.map((a) => [a.id, `@${a.handle}`]));
  const style = (key: string) => styleOptions.find((s) => s.key === key)?.label ?? key;
  return (
    <details className={styles.schedule} open data-testid="schedule-table">
      <summary>See every post</summary>
      <div className={`${styles.tablewrap} ${styles.scheduleScroll}`}>
        <table className={styles.table} aria-label="Schedule">
          <thead>
            <tr>
              <th>Posts at</th>
              <th>Account</th>
              <th>What it is</th>
              <th>Making starts</th>
            </tr>
          </thead>
          {slots.map((s, i) => {
            const prev = slots[i - 1];
            const newDay = !prev || !sameLocalDay(prev.postAt, s.postAt, timezone);
            return (
              <tbody key={s.position}>
                {newDay ? (
                  <tr className={styles.day}>
                    <td colSpan={4}>{dayLabel(s.postAt, now, timezone)}</td>
                  </tr>
                ) : null}
                <tr data-testid="schedule-row">
                  <td className={styles.nowrap}>{hm(s.postAt, timezone)}</td>
                  <td className={styles.nowrap}>{handle.get(s.accountId) ?? ""}</td>
                  <td>{ruleLabel(ruleFor(config, s.postOfDay), style)}</td>
                  <td className={styles.nowrap}>
                    {s.buildAt <= now
                      ? "As soon as the plan is approved"
                      : whenLabel(s.buildAt, now, timezone)}
                  </td>
                </tr>
              </tbody>
            );
          })}
        </table>
      </div>
    </details>
  );
}
