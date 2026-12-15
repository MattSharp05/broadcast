"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { slideIndex, type LibraryStyle } from "@/lib/domain/styles-library";
import styles from "./styles.module.css";

/**
 * A style's example frames as a carousel: a native snap scroller (swipe on touch), arrows that
 * appear only while the pointer is over the card, dots underneath as on an Instagram carousel
 * post, and the name of the video the current frame came from.
 */
export function StyleCarousel({ style }: { style: LibraryStyle }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const n = style.slides.length;

  const onScroll = useCallback(() => {
    const t = track.current;
    if (t) setIndex(slideIndex(t.scrollLeft, t.clientWidth, n));
  }, [n]);

  const go = (d: number) => {
    const t = track.current;
    if (!t) return;
    const next = Math.min(n - 1, Math.max(0, slideIndex(t.scrollLeft, t.clientWidth, n) + d));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollTo({ left: next * t.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };
  // The arrows sit on a card that is itself a link: keep their clicks from opening the style.
  const arrow = (d: number) => (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    go(d);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      go(e.key === "ArrowRight" ? 1 : -1);
    }
  };

  if (n === 0) {
    return (
      <>
        <div className={styles.empty}>
          <span>No examples yet</span>
          <span>Render the test brief</span>
        </div>
        <div className={styles.dots} />
        <div className={styles.meta}>
          <span>Not used yet</span>
          <span>0 examples</span>
        </div>
      </>
    );
  }
  return (
    <>
      <div className={styles.media}>
        <div
          ref={track}
          className={styles.track}
          onScroll={onScroll}
          onKeyDown={onKey}
          tabIndex={0}
          role="group"
          aria-roledescription="carousel"
          aria-label={`${style.name} examples`}
          data-testid="style-track"
        >
          {style.slides.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- static frames from the mirror
            <img
              key={s.img}
              src={s.img}
              alt={`${style.name}, example ${i + 1} of ${n}`}
              loading="lazy"
              draggable={false}
            />
          ))}
        </div>
        {n > 1 ? (
          <>
            <button
              type="button"
              className={`${styles.arrow} ${styles.prev}`}
              aria-label="Previous example"
              hidden={index === 0}
              onClick={arrow(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles.arrow} ${styles.next}`}
              aria-label="Next example"
              hidden={index === n - 1}
              onClick={arrow(1)}
            >
              <ChevronRight aria-hidden="true" />
            </button>
            <span className={styles.count} data-testid="style-count">
              {index + 1}/{n}
            </span>
          </>
        ) : null}
      </div>
      <div className={styles.dots} aria-hidden="true">
        {n > 1
          ? style.slides.map((s, i) => (
              <i key={s.img} data-on={i === index ? "" : undefined} data-testid="style-dot" />
            ))
          : null}
      </div>
      <div className={styles.meta}>
        <span data-testid="style-from">{style.slides[index]?.from}</span>
        <span>
          {n} example{n === 1 ? "" : "s"}
        </span>
      </div>
    </>
  );
}
