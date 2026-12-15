"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import {
  STYLE_FILTERS,
  filterStyles,
  styleCounts,
  type LibraryStyle,
  type StyleFilter,
} from "@/lib/domain/styles-library";
import { StyleCarousel } from "./StyleCarousel";
import styles from "./styles.module.css";

/** The Styles tab: one card per style, its name above and a carousel of example frames inside. */
export function StylesView({ library }: { library: readonly LibraryStyle[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<StyleFilter>("all");
  const shown = filterStyles(library, filter);
  const c = styleCounts(library);
  return (
    <div className={styles.page}>
      <PageHeader
        title="Styles"
        stats={[
          { value: c.total, label: "styles" },
          { value: c.inUse, label: "in use" },
          { value: c.candidates, label: "candidates" },
        ]}
      />
      <div className={styles.body}>
        <div className={styles.filters} role="group" aria-label="Show">
          {STYLE_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => {
                setFilter(f.value);
              }}
            >
              {f.label}
              <span className={styles.tabCount}>{filterStyles(library, f.value).length}</span>
            </button>
          ))}
        </div>
        <ul className={styles.grid} aria-label="Styles">
          {shown.map((s) => (
            <li key={s.id} data-testid="style-item">
              <div className={styles.title}>
                <Link href={`/styles/${s.id}`} data-testid="style-name">
                  {s.name}
                </Link>
                {s.status === "Candidate" ? <span className={styles.tag}>Candidate</span> : null}
              </div>
              {/* The whole card opens the style; the name above is the keyboard and screen-reader
                  link. Arrows inside stop their clicks, so a link can't wrap the card. */}
              <div
                className={styles.card}
                data-testid="style-card"
                onClick={() => {
                  router.push(`/styles/${s.id}`);
                }}
              >
                <StyleCarousel style={s} />
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          The frames stand in for example videos; the label under the dots names the video each came
          from. Candidates are frames from the explainer-video demos. The library is mirrored from
          video-editor (<code>scripts/sync-styles-library.mjs</code>).
        </p>
      </div>
    </div>
  );
}
