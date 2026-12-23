"use client";

import { ArrowLeft, ArrowRight, X } from "lucide-react";
import styles from "./content.module.css";
import type { ReadSlide } from "./slides";

/** The carousel's images in posting order: move, describe or take one out. */
export function SlideList({
  slides,
  alts,
  onAlt,
  onMove,
  onRemove,
  disabled,
}: {
  slides: readonly ReadSlide[];
  alts: Readonly<Record<string, string>>;
  onAlt: (url: string, alt: string) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  disabled?: boolean;
}) {
  return (
    <ol className={styles.slides} data-testid="slide-list">
      {slides.map((s, i) => (
        <li key={s.url} className={styles.slideItem}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL */}
          <img src={s.url} alt={`Image ${i + 1}`} />
          <input
            className={styles.input}
            aria-label={`Image ${i + 1}: description`}
            placeholder={i === 0 ? "Describe it (the cover)" : "Describe it (optional)"}
            maxLength={1000}
            value={alts[s.url] ?? ""}
            disabled={disabled}
            onChange={(e) => {
              onAlt(s.url, e.target.value);
            }}
          />
          <span className={styles.slideButtons}>
            <button
              type="button"
              aria-label={`Move image ${i + 1} earlier`}
              disabled={Boolean(disabled) || i === 0}
              onClick={() => {
                onMove(i, i - 1);
              }}
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Move image ${i + 1} later`}
              disabled={Boolean(disabled) || i === slides.length - 1}
              onClick={() => {
                onMove(i, i + 1);
              }}
            >
              <ArrowRight aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Remove image ${i + 1}`}
              disabled={disabled}
              onClick={() => {
                onRemove(i);
              }}
            >
              <X aria-hidden="true" />
            </button>
          </span>
        </li>
      ))}
    </ol>
  );
}
