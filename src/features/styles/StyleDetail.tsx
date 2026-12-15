"use client";

import { ChevronLeft, Copy } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import type { LibraryStyle } from "@/lib/domain/styles-library";
import { StyleCarousel } from "./StyleCarousel";
import styles from "./styles.module.css";

const SECTIONS = [
  ["overview", "Overview"],
  ["examples", "Examples"],
  ["made", "How it’s made"],
  ["refs", "References"],
  ["versions", "Versions"],
  ["issues", "Open issues"],
  ["lessons", "Lessons"],
  ["score", "Scorecard"],
] as const;

const NOT_RECORDED = <span className={styles.muted}>Not recorded yet</span>;
const value = (v: string) => (v && v !== "—" ? v : NOT_RECORDED);
const list = (items: readonly string[]) =>
  items.length ? (
    <ul>
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  ) : (
    NOT_RECORDED
  );

function Frame({ src, className }: { src: string | null; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- static frames from the mirror
    <img src={src} alt="" className={className} loading="lazy" />
  ) : (
    <span className={`${className ?? ""} ${styles.placeholder}`} />
  );
}

function Section({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section id={`sec-${id}`} className={styles.section} aria-labelledby={`h-${id}`}>
      <h2 id={`h-${id}`}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * One style's page: what it is, the videos made in it, how it's made, its references and brief,
 * its versions, open issues, lessons and scorecard. Actions that need storage or the Factory are
 * shown disabled until they are built (BC-62 → follow-up).
 */
export function StyleDetail({ style: s }: { style: LibraryStyle }) {
  const [active, setActive] = useState<string>("overview");
  const [copied, setCopied] = useState<"" | "ok" | "blocked">("");
  const root = useRef<HTMLDivElement>(null);
  const candidate = s.status === "Candidate";
  const m = s.made;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id.slice(4));
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    el.querySelectorAll("section").forEach((sec) => {
      io.observe(sec);
    });
    return () => {
      io.disconnect();
    };
  }, []);

  const copy = () => {
    navigator.clipboard.writeText(s.brief).then(
      () => {
        setCopied("ok");
      },
      () => {
        setCopied("blocked");
      },
    );
  };
  const soon = "Coming in a follow-up: this needs storage and the Factory";

  return (
    <div className={styles.page} ref={root}>
      <PageHeader
        title={s.name}
        stats={[
          { value: s.status, label: "" },
          { value: s.examples.length, label: s.examples.length === 1 ? "video" : "videos" },
          { value: s.issues.length, label: s.issues.length === 1 ? "open issue" : "open issues" },
        ]}
        actions={
          <>
            <Button variant="primary" disabled title={soon}>
              Render test brief
            </Button>
            <Button disabled title={soon}>
              Use for next video
            </Button>
            <Button disabled title={soon}>
              {candidate ? "Promote" : "Retire"}
            </Button>
          </>
        }
      />
      <div className={styles.body}>
        <Link href="/styles" className={styles.back}>
          <ChevronLeft aria-hidden="true" /> All styles
        </Link>
        <p className={styles.summary}>{s.summary}</p>
        <nav className={styles.jump} aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#sec-${id}`}
              data-on={active === id ? "" : undefined}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              {label}
            </a>
          ))}
        </nav>

        <section id="sec-overview" className={styles.section} aria-label="Overview">
          <div className={styles.ov}>
            <div className={`${styles.card} ${styles.still}`}>
              <StyleCarousel style={s} />
            </div>
            <div>
              <div className={styles.facts}>
                <div className={styles.panel}>
                  <h3>Suits</h3>
                  {list(s.suits)}
                </div>
                <div className={styles.panel}>
                  <h3>Avoid for</h3>
                  {list(s.avoid)}
                </div>
                {s.signature ? (
                  <div className={styles.panel}>
                    <h3>Signature</h3>
                    <p>{s.signature}</p>
                  </div>
                ) : null}
              </div>
              {s.failure ? (
                <div className={styles.fail}>
                  {s.failure_img ? <Frame src={s.failure_img} /> : null}
                  <div>
                    <b>Typical failure</b>
                    {s.failure}
                    {s.failure_note ? <p className={styles.muted}>{s.failure_note}</p> : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <Section id="examples" title="Examples">
          {s.examples.length ? (
            <div className={styles.examples}>
              {s.examples.map((e) => (
                <div key={e.title} className={`${styles.panel} ${styles.example}`}>
                  <Frame src={e.img} />
                  <div>
                    <b>{e.title}</b>
                    <div className={styles.muted}>
                      {e.date} · {e.length} · {e.format}
                    </div>
                    <p>{e.note}</p>
                    <div className={styles.stats}>
                      {["Views at 72 h", "Retention", "Saves"].map((k) => (
                        <div key={k}>
                          <b>—</b>
                          <span>{k}</span>
                        </div>
                      ))}
                    </div>
                    <div className={styles.muted}>Not in Insights yet · {e.cost}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.none}>No videos made in this style yet.</div>
          )}
        </Section>

        <Section id="made" title="How it’s made">
          <div className={styles.made}>
            <div className={styles.panel}>
              <h3>Skill and pages to read first</h3>
              <p>{m.skill}</p>
              {list(m.pages)}
            </div>
            <div className={styles.panel}>
              <h3>Kit parts</h3>
              {list(m.kit)}
              <h3>Tools</h3>
              {list(m.tools)}
            </div>
            <div className={styles.panel}>
              <h3>Look</h3>
              <dl>
                <dt>Palette</dt>
                <dd>
                  {m.palette.length ? (
                    <span className={styles.swatches}>
                      {m.palette.map((c) => (
                        // The style's own colours are data, not UI colour.
                        <i key={c} style={{ background: c }} title={c} />
                      ))}
                    </span>
                  ) : (
                    NOT_RECORDED
                  )}
                </dd>
                <dt>Type</dt>
                <dd>{value(m.type)}</dd>
                <dt>Light</dt>
                <dd>{value(m.light)}</dd>
                <dt>Camera</dt>
                <dd>{value(m.camera)}</dd>
                <dt>Frame rate</dt>
                <dd>{value(m.fps)}</dd>
              </dl>
            </div>
            <div className={styles.panel}>
              <h3>Sound</h3>
              <p>{value(m.sound)}</p>
              <h3>Render cost</h3>
              <p>{value(m.cost)}</p>
            </div>
          </div>
        </Section>

        <Section id="refs" title="References">
          {s.refs.length ? (
            <div className={styles.refs}>
              {s.refs.map((r) => (
                <div key={r.title} className={styles.panel}>
                  {r.img ? <Frame src={r.img} className={styles.refImg} /> : null}
                  <b>
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer">
                        {r.title}
                      </a>
                    ) : (
                      r.title
                    )}
                  </b>
                  <p>{r.note}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.none}>No reference videos saved for this style yet.</div>
          )}
          <div className={styles.brief}>
            <div className={styles.briefRow}>
              <h3>
                {s.brief_title ??
                  (candidate
                    ? "Demo brief (from STYLE.md)"
                    : "Style brief (what a Factory session receives)")}
              </h3>
              <Button onClick={copy}>
                <Copy aria-hidden="true" />
                {copied === "ok" ? "Copied" : copied === "blocked" ? "Copy blocked" : "Copy"}
              </Button>
            </div>
            <p data-testid="style-brief">{s.brief}</p>
          </div>
          {s.shotplan?.length ? (
            <>
              <h3 className={styles.sub}>{s.shotplan_title ?? "Shot plan of the demo"}</h3>
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      {(s.shotplan[0] ?? []).map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.shotplan.slice(1).map((r, i) => (
                      <tr key={i}>
                        {r.map((c, j) => (
                          <td key={j}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {s.rules?.length ? (
            <>
              <h3 className={styles.sub}>Production rules</h3>
              <ul className={styles.lessons}>
                {s.rules.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          ) : null}
        </Section>

        <Section id="versions" title="Versions">
          <div className={styles.none}>
            Test brief: not rendered in this style yet. Each change to the style renders the same
            brief again, so versions compare like for like.
          </div>
          {s.versions.length ? (
            <>
              <h3 className={styles.sub}>History from past work</h3>
              <div className={styles.versions}>
                {s.versions.map((v) => (
                  <div key={v.label} className={styles.version}>
                    <Frame src={v.img} />
                    <b>{v.label}</b>
                    <span>{v.date || "Date not recorded"}</span>
                    <p>{v.change}</p>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </Section>

        <Section
          id="issues"
          title={
            <>
              Open issues <span className={styles.muted}>{s.issues.length}</span>
            </>
          }
        >
          {s.issues.length ? (
            <ul className={styles.issues}>
              {s.issues.map((x) => (
                <li key={x.text} className={styles.issue} data-testid="style-issue">
                  <Frame src={x.img} />
                  <div>
                    <div>{x.text}</div>
                    <small>
                      {x.who} · {x.date}
                    </small>
                  </div>
                  <span className={styles.open}>Open</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>No open issues.</p>
          )}
          <p className={styles.muted}>
            An issue stays open until a new version shows it fixed. Adding issues from here comes
            with storage in a follow-up.
          </p>
        </Section>

        <Section id="lessons" title="Lessons">
          <ul className={styles.lessons}>
            {s.lessons.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Section>

        <Section id="score" title="Scorecard">
          {s.versions.length ? (
            <div className={styles.tableWrap}>
              <table>
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Your rating</th>
                    <th>Render cost</th>
                    <th>Posted results</th>
                  </tr>
                </thead>
                <tbody>
                  {s.versions.map((v, k) => (
                    <tr key={v.label}>
                      <td>{v.label}</td>
                      <td className={styles.muted}>Not rated</td>
                      <td>{k === s.versions.length - 1 ? value(m.cost) : "—"}</td>
                      <td className={styles.muted}>Not in Insights yet</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.muted}>The scorecard fills in once the style has a version.</p>
          )}
        </Section>
      </div>
    </div>
  );
}
