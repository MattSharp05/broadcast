"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { VersionView } from "@/lib/db/studio-page";
import styles from "./studio.module.css";

/** An image carousel's version (ADR 0014): one slide at a time, with every slide below it. */
export function SlideViewer({
  version,
  index,
  onIndex,
}: {
  version: VersionView;
  index: number;
  onIndex: (i: number) => void;
}) {
  const slides = version.slides ?? [];
  const slide = slides[index] ?? slides[0];
  const last = slides.length - 1;
  if (!slide) return null;
  return (
    <div className={styles.player} data-testid="slides" role="group" aria-label="Slides">
      <div
        className={styles.slideFrame}
        style={{ aspectRatio: `${slide.width || 4} / ${slide.height || 5}` }}
      >
        {slide.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={slide.url} alt={slide.alt || `Slide ${index + 1}`} />
        ) : (
          <div className={styles.noVideo}>This image was cleared to save space.</div>
        )}
      </div>
      <div className={styles.slideNav}>
        <button
          type="button"
          className={styles.slideStep}
          aria-label="Previous slide"
          disabled={index <= 0}
          onClick={() => {
            onIndex(index - 1);
          }}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <span className={styles.meta} aria-live="polite">
          Slide {index + 1} of {slides.length}
        </span>
        <button
          type="button"
          className={styles.slideStep}
          aria-label="Next slide"
          disabled={index >= last}
          onClick={() => {
            onIndex(index + 1);
          }}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <ol className={styles.slideStrip}>
        {slides.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              aria-label={`Slide ${i + 1}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => {
                onIndex(i);
              }}
            >
              {s.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.url} alt="" loading="lazy" />
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      {slide.alt ? <p className={styles.help}>Alt text: {slide.alt}</p> : null}
    </div>
  );
}
