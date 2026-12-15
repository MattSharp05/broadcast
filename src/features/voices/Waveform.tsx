"use client";

import { usePlayer } from "./player";
import styles from "./voices.module.css";

interface WaveformProps {
  src: string | null | undefined;
  /** 0-1 levels; an empty list draws a flat line. */
  peaks: readonly number[];
  height?: number;
}

/** The take's real levels; the part already played is drawn in the played colour. */
export function Waveform({ src, peaks, height = 30 }: WaveformProps) {
  const player = usePlayer();
  const progress = src && player.src === src ? player.progress : 0;
  const bars = peaks.length ? peaks : Array.from({ length: 40 }, () => 0.06);
  return (
    <span className={styles.wave} style={{ height }} aria-hidden="true">
      {bars.map((p, i) => (
        <b
          key={i}
          data-played={i / bars.length < progress ? "" : undefined}
          style={{ height: `${Math.max(8, Math.round(p * 100))}%` }}
        />
      ))}
    </span>
  );
}
