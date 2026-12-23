"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { FORMAT_LABELS, type ContentFormat } from "@/lib/domain/carousel";
import { styleLook } from "@/lib/domain/factory/looks";
import { SUGGESTED_GENRES, genreLabel } from "@/lib/domain/genres";
import { ANY_POST, QUOTA_PER_DAY, type PostRule, type RoutineConfig } from "@/lib/domain/routines";
import styles from "./routines.module.css";

const LOOKS = [
  ["any", "2D or 3D"],
  ["2d", "2D"],
  ["3d", "3D"],
] as const;

/** One rule per post of the day: the stored rules, gone through again when the day is longer. */
export function rulesForDay(pattern: readonly PostRule[], postsPerDay: number): PostRule[] {
  return Array.from(
    { length: postsPerDay },
    (_, i) => pattern[i % Math.max(1, pattern.length)] ?? ANY_POST,
  );
}

/**
 * "The second video of the 5 is 2D": what each post of the day must be (ADR 0014). In a routine
 * there is a row for every post of the day; a template, which has no posts per day, adds rows.
 */
export function PatternEditor({
  value,
  onChange,
  postsPerDay,
  styleOptions,
  disabled,
}: {
  value: RoutineConfig;
  onChange: (next: RoutineConfig) => void;
  postsPerDay?: number;
  styleOptions: { key: string; label: string }[];
  disabled?: boolean;
}) {
  const on = value.pattern.length > 0;
  const day = postsPerDay ? Math.min(QUOTA_PER_DAY, Math.max(1, Math.floor(postsPerDay))) : null;
  const rows = !on ? [] : day ? rulesForDay(value.pattern, day) : value.pattern;
  const set = (pattern: PostRule[]) => {
    onChange({ ...value, pattern });
  };
  const edit = (i: number, patch: Partial<PostRule>) => {
    set(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  const genres = SUGGESTED_GENRES.map((g) => g.key);

  return (
    <section className={styles.section} aria-labelledby="pattern-h" data-testid="pattern">
      <div className={styles.sectionHead}>
        <h2 id="pattern-h">What each post of the day is</h2>
      </div>
      <div className={styles.segmented} role="group" aria-label="Rules per post">
        <button
          type="button"
          aria-pressed={!on}
          disabled={disabled}
          onClick={() => {
            set([]);
          }}
        >
          Let the planner mix
        </button>
        <button
          type="button"
          aria-pressed={on}
          disabled={disabled}
          onClick={() => {
            if (!on) set(Array.from({ length: day ?? 1 }, () => ({ ...ANY_POST })));
          }}
        >
          A rule for each post
        </button>
      </div>
      <p className={styles.help}>
        {on
          ? "The same rules repeat every day, on every account. The planner can't break them."
          : "Every post is a video in any of the styles below. Choose “A rule for each post” to say, for example, that the second one is 2D or the last one is an image carousel."}
      </p>
      {rows.map((r, i) => {
        const styleList = styleOptions.filter(
          (s) => r.look === "any" || styleLook(s.key) === r.look,
        );
        return (
          <fieldset key={i} className={styles.ruleRow} data-testid="post-rule">
            <legend>Post {i + 1}</legend>
            <label className={styles.field}>
              Kind
              <select
                className={styles.select}
                value={r.format}
                disabled={disabled}
                onChange={(e) => {
                  edit(i, { format: e.target.value as ContentFormat });
                }}
              >
                {Object.entries(FORMAT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Look
              <select
                className={styles.select}
                value={r.look}
                disabled={disabled}
                onChange={(e) => {
                  // A style of the other look no longer fits.
                  edit(i, { look: e.target.value as PostRule["look"], styles: [] });
                }}
              >
                {LOOKS.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Style
              <select
                className={styles.select}
                value={r.styles.length > 1 ? "several" : (r.styles[0] ?? "")}
                disabled={disabled}
                onChange={(e) => {
                  edit(i, { styles: e.target.value ? [e.target.value] : [] });
                }}
              >
                <option value="">
                  Any{r.look === "any" ? "" : ` ${r.look.toUpperCase()} style`}
                </option>
                {r.styles.length > 1 ? (
                  <option value="several" disabled>
                    {r.styles
                      .map((k) => styleOptions.find((s) => s.key === k)?.label ?? k)
                      .join(" or ")}
                  </option>
                ) : null}
                {styleList.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Genre
              <select
                className={styles.select}
                value={r.genre ?? ""}
                disabled={disabled}
                onChange={(e) => {
                  edit(i, { genre: e.target.value || null });
                }}
              >
                <option value="">Any</option>
                {(r.genre && !genres.includes(r.genre) ? [r.genre, ...genres] : genres).map((g) => (
                  <option key={g} value={g}>
                    {genreLabel(g)}
                  </option>
                ))}
              </select>
            </label>
            <label className={`${styles.field} ${styles.ruleNote}`}>
              Note for the planner (optional)
              <input
                className={styles.input}
                maxLength={300}
                value={r.note}
                disabled={disabled}
                onChange={(e) => {
                  edit(i, { note: e.target.value });
                }}
              />
            </label>
            {!day ? (
              <Button
                variant="ghost"
                aria-label={`Remove the rule for post ${i + 1}`}
                disabled={disabled}
                onClick={() => {
                  set(rows.filter((_, j) => j !== i));
                }}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : null}
          </fieldset>
        );
      })}
      {on && !day && rows.length < QUOTA_PER_DAY ? (
        <div>
          <Button
            disabled={disabled}
            onClick={() => {
              set([...rows, { ...ANY_POST }]);
            }}
          >
            <Plus aria-hidden="true" />
            Add a post
          </Button>
        </div>
      ) : null}
    </section>
  );
}
