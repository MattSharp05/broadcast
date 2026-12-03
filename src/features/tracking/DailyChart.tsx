"use client";

import { useEffect, useRef, useState } from "react";
import { compactCount } from "@/lib/domain/format";
import type { DayTotal } from "@/lib/domain/tracking";
import styles from "./tracking.module.css";

export type Metric = "views" | "posts" | "likes" | "comments" | "shares" | "saves";

const HEIGHT = 260;
const PAD = { top: 28, right: 12, bottom: 26, left: 44 };

/** Clean axis ticks: 0 and three round steps up to at least `max`. */
function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 3;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough) ?? rough);
  return [0, step, step * 2, step * 3, ...(step * 3 < max ? [step * 4] : [])];
}

function axisLabel(n: number, top: number): string {
  return top >= 10_000 ? compactCount(n) : n.toLocaleString("en-GB");
}

function shortDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function longDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * Daily gains as columns: one series (no legend; the card's title names it). The best day is
 * labelled, today (still running) is lighter, and the average sits behind as a hairline. Hover or
 * focus a day for its number.
 */
export function DailyChart({
  series,
  metric,
  today,
}: {
  series: readonly DayTotal[];
  metric: Metric;
  today: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setWidth(Math.max(280, Math.round(e.contentRect.width)));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  const values = series.map((d) => d[metric]);
  const full = values.slice(0, -1);
  const avg = full.length ? full.reduce((s, v) => s + v, 0) / full.length : 0;
  const max = Math.max(1, ...values);
  const t = ticks(max);
  const top = t[t.length - 1] ?? max;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, series.length);
  const gap = slot >= 6 ? 2 : slot >= 3 ? 1 : 0;
  const barW = Math.max(1, Math.min(24, slot - gap));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  let bestI = -1;
  values.forEach((v, i) => {
    if (v > 0 && (bestI < 0 || v > (values[bestI] ?? 0))) bestI = i;
  });
  const labelEvery = Math.ceil(series.length / Math.max(2, Math.floor(plotW / 70)));
  const h = hover === null ? null : series[hover];

  return (
    <div className={styles.chart} ref={wrap} data-testid="daily-chart">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Daily ${metric}: ${values.length} days, best ${compactCount(values[bestI] ?? 0)}`}
        onMouseLeave={() => {
          setHover(null);
        }}
      >
        {t.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(v)}
              y2={y(v)}
              className={styles.grid}
            />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className={styles.axis}>
              {axisLabel(v, top)}
            </text>
          </g>
        ))}
        {series.map((d, i) => {
          const v = values[i] ?? 0;
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const bh = Math.max(v > 0 ? 2 : 0, y(0) - y(v));
          const r = Math.min(4, barW / 2, bh);
          const isToday = d.day === today;
          return (
            <g key={d.day}>
              {bh > 0 ? (
                <path
                  d={`M${x},${y(0)} v${-(bh - r)} q0,${-r} ${r},${-r} h${barW - 2 * r} q${r},0 ${r},${r} v${bh - r} z`}
                  className={styles.bar}
                  data-best={i === bestI ? "" : undefined}
                  data-today={isToday ? "" : undefined}
                  data-hover={hover === i ? "" : undefined}
                />
              ) : null}
              {i === bestI && barW >= 6 ? (
                <text x={x + barW / 2} y={y(v) - 8} textAnchor="middle" className={styles.barLabel}>
                  {compactCount(v)}
                </text>
              ) : null}
              {i % labelEvery === 0 || i === series.length - 1 ? (
                <text
                  x={PAD.left + i * slot + slot / 2}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className={styles.axis}
                >
                  {isToday ? "Today" : shortDay(d.day)}
                </text>
              ) : null}
              <rect
                x={PAD.left + i * slot}
                y={PAD.top}
                width={slot}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => {
                  setHover(i);
                }}
              />
            </g>
          );
        })}
        {avg > 0 ? (
          <g>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(avg)}
              y2={y(avg)}
              className={styles.avgLine}
            />
            <text x={PAD.left + 6} y={y(avg) - 6} textAnchor="start" className={styles.avgLabel}>
              Average{" "}
              {avg < 10
                ? avg.toLocaleString("en-GB", { maximumFractionDigits: 1 })
                : compactCount(Math.round(avg))}
            </text>
          </g>
        ) : null}
      </svg>
      {h && hover !== null ? (
        <div
          className={styles.tip}
          style={{
            left: Math.min(width - 90, Math.max(90, PAD.left + hover * slot + slot / 2)),
            top: Math.max(4, y(values[hover] ?? 0) - (metric === "posts" ? 52 : 68)),
          }}
          role="status"
        >
          <span>
            <b>{(values[hover] ?? 0).toLocaleString("en-GB")}</b> {metric}
          </span>
          <span>
            {longDay(h.day)}
            {h.day === today ? ", so far" : ""}
          </span>
          {metric === "posts" ? null : (
            <span>
              {h.posts} {h.posts === 1 ? "post" : "posts"} that day
            </span>
          )}
        </div>
      ) : null}
      <table className={styles.srOnly}>
        <caption>Daily {metric}</caption>
        <tbody>
          {series.map((d, i) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{values[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
