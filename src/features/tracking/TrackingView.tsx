"use client";

import {
  ArrowRight,
  ExternalLink,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { PlatformGlyph } from "@/components/PlatformGlyph";
import { StatusDot } from "@/components/StatusDot";
import { ROUTINE_TONES } from "@/features/routines/tones";
import type { TrackedRoutine, TrackedVideo, TrackingData } from "@/lib/db/tracking";
import { CostCard } from "./CostCard";
import { NO_TOKENS, addTotals, tokenBreakdown, totalTokens } from "@/lib/domain/factory/usage";
import { compactCount, shortDate } from "@/lib/domain/format";
import { NOT_POSTED_STATUSES, ROUTINE_STATUS_LABELS, outcomeLine } from "@/lib/domain/routines";
import {
  RANGES,
  freshness,
  summarize,
  viewsPerVideo,
  type DayTotal,
  type RangeId,
} from "@/lib/domain/tracking";
import { DailyChart, type Metric } from "./DailyChart";
import styles from "./tracking.module.css";

export const PLATFORMS = [
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "youtube", label: "YouTube" },
] as const;

/** The Sandbox's fake accounts stand in for Instagram. */
export function platformOf(platform: string): string {
  return platform === "fake" ? "instagram" : platform;
}

const full = (n: number) => Math.round(n).toLocaleString("en-GB");

function pct(x: number): string {
  const v = Math.round(x * 100);
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}%`;
}

function dayName(day: string, style: "long" | "short" = "short"): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: style === "long" ? "long" : "short",
    timeZone: "UTC",
  });
}

const SORTS = [
  { id: "newest", label: "Newest" },
  { id: "range", label: "Views in period" },
  { id: "total", label: "All-time views" },
  { id: "engagement", label: "Engagement" },
  { id: "tokens", label: "Most tokens" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

function engagement(v: TrackedVideo): number | null {
  if (!v.views) return null;
  return ((v.likes ?? 0) + (v.comments ?? 0) + (v.shares ?? 0) + (v.saves ?? 0)) / v.views;
}

interface TrackingViewProps {
  data: TrackingData;
  range: RangeId;
  days: { from: string; to: string; prevFrom: string; prevTo: string; days: number };
  initialAccount: string;
  initialPlatform: string;
  /** "all", "none" (videos outside a routine) or a routine id. */
  initialRoutine: string;
  timezone: string;
  refresh: (force: boolean) => Promise<{ synced: number; failed: number }>;
}

export function TrackingView({
  data,
  range,
  days,
  initialAccount,
  initialPlatform,
  initialRoutine,
  timezone,
  refresh,
}: TrackingViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [platform, setPlatform] = useState(initialPlatform);
  const [account, setAccount] = useState(initialAccount);
  const [routine, setRoutine] = useState(
    initialRoutine === "none" || data.routines.some((r) => r.id === initialRoutine)
      ? initialRoutine
      : "all",
  );
  const routineShown = data.routines.find((r) => r.id === routine) ?? null;
  const [metric, setMetric] = useState<Metric>("views");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("newest");
  const [refreshing, startRefresh] = useTransition();
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const loaded = useRef(false);
  // Real time for "Updated 3 min ago" (set after the first refresh: never during render).
  const [clock, setClock] = useState<Date | null>(null);

  // Fresh numbers on every visit: accounts not synced in the last 15 minutes are fetched now.
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    startRefresh(async () => {
      const r = await refresh(false);
      if (r.synced > 0) router.refresh();
      setClock(new Date());
    });
  }, [refresh, router]);

  function refreshNow() {
    setRefreshNote(null);
    startRefresh(async () => {
      const r = await refresh(true);
      router.refresh();
      setClock(new Date());
      setRefreshNote(
        r.failed > 0
          ? `${r.failed} account${r.failed === 1 ? "" : "s"} couldn't be updated. See Accounts.`
          : null,
      );
    });
  }

  function setParam(key: string, value: string, fallback: string) {
    const params = new URLSearchParams(window.location.search);
    if (value === fallback) params.delete(key);
    else params.set(key, value);
    const q = params.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  }

  const brands = useMemo(
    () => [...new Set(data.accounts.map((a) => a.brand))].sort((a, b) => a.localeCompare(b)),
    [data.accounts],
  );
  const platformsPresent = new Set(data.accounts.map((a) => platformOf(a.platform)));

  const inView = useMemo(() => {
    return new Set(
      data.accounts
        .filter((a) => platform === "all" || platformOf(a.platform) === platform)
        .filter((a) =>
          account === "all"
            ? true
            : account.startsWith("brand:")
              ? a.brand === account.slice(6)
              : a.id === account,
        )
        .map((a) => a.id),
    );
  }, [data.accounts, platform, account]);

  // In view: the accounts above, and the routine that made the video (ADR 0010 → Routines).
  const shown = useMemo(() => {
    const routineOk = (id: string | null) =>
      routine === "all" ? true : routine === "none" ? id === null : id === routine;
    return (x: { accountId: string; routineId: string | null }) =>
      inView.has(x.accountId) && routineOk(x.routineId);
  }, [inView, routine]);

  const summary = useMemo(() => {
    const rows = data.days.filter(shown);
    return summarize({
      rows: rows.filter((d) => d.day >= days.from),
      previousRows: rows.filter((d) => d.day <= days.prevTo),
      from: days.from,
      to: days.to,
    });
  }, [data.days, shown, days]);

  const byAccount = useMemo(() => {
    const totals = new Map<string, number>();
    for (const d of data.days) {
      if (!shown(d) || d.day < days.from) continue;
      totals.set(d.accountId, (totals.get(d.accountId) ?? 0) + d.views);
    }
    return data.accounts
      .filter((a) => inView.has(a.id) && (routine === "all" || totals.has(a.id)))
      .map((a) => ({ account: a, views: totals.get(a.id) ?? 0 }))
      .sort((a, b) => b.views - a.views);
  }, [data.days, data.accounts, inView, shown, routine, days.from]);

  const byWeekday = useMemo(() => {
    const sums = Array.from({ length: 7 }, () => ({ total: 0, n: 0 }));
    // Full days only: today is still running.
    for (const d of summary.series.slice(0, -1)) {
      const w = (new Date(`${d.day}T12:00:00Z`).getUTCDay() + 6) % 7;
      const s = sums[w];
      if (s) {
        s.total += d.views;
        s.n += 1;
      }
    }
    return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({
      label,
      avg: (sums[i]?.n ?? 0) > 0 ? (sums[i]?.total ?? 0) / (sums[i]?.n ?? 1) : 0,
    }));
  }, [summary.series]);

  const videos = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.videos.filter(shown).filter((v) => !q || v.caption.toLowerCase().includes(q));
    const by: Record<SortId, (v: TrackedVideo) => number> = {
      range: (v) => v.rangeViews,
      total: (v) => v.views ?? -1,
      newest: (v) => (v.publishedAt ? Date.parse(v.publishedAt) : 0),
      engagement: (v) => engagement(v) ?? -1,
      tokens: (v) => (v.tokens ? totalTokens(v.tokens) : -1),
    };
    return [...list].sort((a, b) => by[sort](b) - by[sort](a));
  }, [data.videos, shown, query, sort]);

  // Claude tokens for the videos in view published in the period (ADR 0010 → Tokens).
  const tokenStats = useMemo(() => {
    const made = data.videos.filter(
      (v) => shown(v) && v.publishedAt !== null && v.publishedAt.slice(0, 10) >= days.from,
    );
    const reported = made.filter((v) => v.tokens !== null);
    const sum = reported.reduce((t, v) => addTotals(t, v.tokens ?? NO_TOKENS), NO_TOKENS);
    const views = reported.reduce((n, v) => n + v.rangeViews, 0);
    return { posted: made.length, reported: reported.length, sum, views };
  }, [data.videos, shown, days.from]);
  const tokensUsed = totalTokens(tokenStats.sum);

  // Lifetime views of the videos in view posted in the period.
  const perVideo = useMemo(
    () =>
      viewsPerVideo(
        data.videos
          .filter(
            (v) => shown(v) && v.publishedAt !== null && v.publishedAt.slice(0, 10) >= days.from,
          )
          .map((v) => v.views),
      ),
    [data.videos, shown, days.from],
  );

  const accountById = new Map(data.accounts.map((a) => [a.id, a]));
  const syncedTimes = data.accounts
    .filter((a) => inView.has(a.id) && a.syncedAt)
    .map((a) => Date.parse(a.syncedAt ?? ""));
  const oldestSync = syncedTimes.length ? new Date(Math.min(...syncedTimes)) : null;
  const maxByAccount = Math.max(1, ...byAccount.map((b) => b.views));
  const maxWeekday = Math.max(1, ...byWeekday.map((w) => w.avg));
  const bestWeekday = byWeekday.reduce((a, b) => (b.avg > a.avg ? b : a));
  const vsAvg = summary.todayVsAverage;
  const rangeLabel = RANGES.find((r) => r.id === range)?.label ?? "";
  const noData = data.videos.length === 0;

  return (
    <>
      <PageHeader
        title="Tracking"
        stats={[
          {
            value: refreshing || !clock ? "Updating…" : freshness(oldestSync, clock),
            label: "",
          },
          { value: full(videos.length), label: videos.length === 1 ? "video" : "videos" },
          { value: byAccount.length, label: byAccount.length === 1 ? "account" : "accounts" },
        ]}
        actions={
          <Button onClick={refreshNow} disabled={refreshing} data-testid="tracking-refresh">
            <RefreshCw aria-hidden="true" className={refreshing ? styles.spin : undefined} />
            {refreshing ? "Updating" : "Refresh"}
          </Button>
        }
      />

      <div className={styles.page}>
        <div className={styles.filters} role="toolbar" aria-label="Filters">
          <div className={styles.seg} role="tablist" aria-label="Period">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={r.id === range}
                onClick={() => {
                  setParam("range", r.id, "28d");
                }}
              >
                {r.label.replace("Last ", "")}
              </button>
            ))}
          </div>
          <div className={styles.seg} role="tablist" aria-label="Platform">
            <button
              type="button"
              role="tab"
              aria-selected={platform === "all"}
              onClick={() => {
                setPlatform("all");
                setParam("platform", "all", "all");
              }}
            >
              All platforms
            </button>
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={platform === p.id}
                disabled={!platformsPresent.has(p.id)}
                title={
                  platformsPresent.has(p.id) ? undefined : `No ${p.label} account connected yet`
                }
                onClick={() => {
                  setPlatform(p.id);
                  setParam("platform", p.id, "all");
                }}
              >
                <PlatformGlyph platform={p.id} width={14} height={14} />
                {p.label}
              </button>
            ))}
          </div>
          <select
            className={styles.select}
            aria-label="Account"
            value={account}
            onChange={(e) => {
              setAccount(e.target.value);
              setParam("account", e.target.value, "all");
            }}
          >
            <option value="all">All accounts</option>
            {brands.map((b) => (
              <optgroup key={b} label={b}>
                {data.accounts.filter((a) => a.brand === b).length > 1 ? (
                  <option value={`brand:${b}`}>All of {b}</option>
                ) : null}
                {data.accounts
                  .filter((a) => a.brand === b)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      @{a.handle}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          {data.routines.length > 0 ? (
            <select
              className={styles.select}
              aria-label="Routine"
              value={routine}
              onChange={(e) => {
                setRoutine(e.target.value);
                setParam("routine", e.target.value, "all");
              }}
            >
              <option value="all">All videos</option>
              <option value="none">Not from a routine</option>
              <optgroup label="Routines">
                {data.routines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            </select>
          ) : null}
          {refreshNote ? <p className={styles.note}>{refreshNote}</p> : null}
        </div>

        {routineShown ? (
          <RoutineAbout
            routine={routineShown}
            handles={data.accounts
              .filter((a) => routineShown.accountIds.includes(a.id))
              .map((a) => `@${a.handle}`)}
            timezone={timezone}
          />
        ) : null}

        {noData ? (
          <section className={styles.empty}>
            <h2>No videos tracked yet</h2>
            <p>
              Broadcast fetches every video on your connected accounts once an hour, and whenever
              you open this page. Connect an account on Accounts, or press Refresh.
            </p>
          </section>
        ) : (
          <>
            <section className={styles.hero} aria-label="Views today" data-testid="tracking-today">
              <div className={styles.heroMain}>
                <span className={styles.label}>Views today</span>
                <strong className={styles.big} data-testid="views-today">
                  {full(summary.today)}
                </strong>
                <span
                  className={styles.heroDelta}
                  data-tone={vsAvg === null ? undefined : vsAvg >= 0 ? "up" : "down"}
                >
                  {vsAvg === null ? (
                    "No average yet"
                  ) : (
                    <>
                      {vsAvg >= 0 ? (
                        <TrendingUp aria-hidden="true" />
                      ) : (
                        <TrendingDown aria-hidden="true" />
                      )}
                      {pct(vsAvg)} against your average day
                    </>
                  )}
                </span>
                <span className={styles.heroSub}>
                  {dayName(days.to, "long")} so far. Yesterday: {full(summary.yesterday)}
                </span>
              </div>
              <dl className={styles.heroStats}>
                <div>
                  <dt>Average a day</dt>
                  <dd data-testid="views-average">{full(summary.averageDaily)}</dd>
                  <small>{rangeLabel.toLowerCase()}</small>
                </div>
                <div>
                  <dt>Best day</dt>
                  <dd data-testid="views-best">{summary.best ? full(summary.best.views) : "—"}</dd>
                  <small>{summary.best ? dayName(summary.best.day) : "No views yet"}</small>
                </div>
                <div>
                  <dt>Last 7 days, a day</dt>
                  <dd>{full(summary.average7)}</dd>
                  <small>
                    {summary.averageDaily > 0
                      ? `${pct(summary.average7 / summary.averageDaily - 1)} against the period`
                      : "—"}
                  </small>
                </div>
                <div>
                  <dt>Above average</dt>
                  <dd>
                    {summary.streak} {summary.streak === 1 ? "day" : "days"}
                  </dd>
                  <small>in a row, up to yesterday</small>
                </div>
              </dl>
            </section>

            <section className={styles.card}>
              <header className={styles.cardHead}>
                <div>
                  <h2>Daily {metric}</h2>
                  <p>
                    {metric === "posts"
                      ? `Videos published each day, ${rangeLabel.toLowerCase()}.`
                      : `What every video in view gained each day, ${rangeLabel.toLowerCase()}.`}
                  </p>
                </div>
                <div className={styles.seg} role="tablist" aria-label="Metric">
                  {(["views", "posts", "likes", "comments", "shares", "saves"] as const).map(
                    (m) => (
                      <button
                        key={m}
                        type="button"
                        role="tab"
                        aria-selected={metric === m}
                        onClick={() => {
                          setMetric(m);
                        }}
                      >
                        {m[0]?.toUpperCase()}
                        {m.slice(1)}
                      </button>
                    ),
                  )}
                </div>
              </header>
              <DailyChart series={summary.series} metric={metric} today={days.to} />
            </section>

            <dl className={styles.totals} aria-label={`Totals, ${rangeLabel.toLowerCase()}`}>
              <div>
                <dt>Total views</dt>
                <dd data-testid="views-total">{full(summary.total.views)}</dd>
                <small
                  data-tone={
                    summary.change === null ? undefined : summary.change >= 0 ? "up" : "down"
                  }
                >
                  {summary.change === null
                    ? "No earlier period"
                    : `${pct(summary.change)} on the ${days.days} days before`}
                </small>
              </div>
              <div>
                <dt>Posts</dt>
                <dd data-testid="posts-total">{full(summary.total.posts)}</dd>
                <small data-testid="posts-per-day">
                  {summary.postsPerDay.toLocaleString("en-GB", { maximumFractionDigits: 1 })} a day
                  on average
                </small>
              </div>
              <div>
                <dt>Views a video</dt>
                <dd data-testid="views-per-video">
                  {perVideo.average === null ? "—" : full(perVideo.average)}
                </dd>
                <small>
                  {perVideo.median === null
                    ? "No videos posted in this period"
                    : `median ${full(perVideo.median)}, ${perVideo.videos} ${perVideo.videos === 1 ? "video" : "videos"} posted`}
                </small>
              </div>
              <div>
                <dt>Engagement</dt>
                <dd>
                  {summary.engagementRate === null
                    ? "—"
                    : `${(summary.engagementRate * 100).toFixed(1)}%`}
                </dd>
                <small>likes, comments, shares and saves per view</small>
              </div>
              <Total label="Likes" value={summary.total.likes} />
              <Total label="Comments" value={summary.total.comments} />
              <Total label="Shares" value={summary.total.shares} />
              <Total label="Saves" value={summary.total.saves} />
            </dl>

            <div className={styles.split}>
              <section className={styles.card} aria-label="Views by account">
                <header className={styles.cardHead}>
                  <div>
                    <h2>By account</h2>
                    <p>Views gained, {rangeLabel.toLowerCase()}.</p>
                  </div>
                </header>
                <ul className={styles.hbars}>
                  {byAccount.map(({ account: a, views }) => (
                    <li key={a.id}>
                      <span className={styles.hbarName}>
                        <PlatformGlyph platform={platformOf(a.platform)} width={14} height={14} />@
                        {a.handle}
                      </span>
                      <span className={styles.hbarTrack}>
                        <span style={{ width: `${(views / maxByAccount) * 100}%` }} />
                      </span>
                      <span className={styles.hbarValue}>{compactCount(views)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className={styles.card} aria-label="Views by weekday">
                <header className={styles.cardHead}>
                  <div>
                    <h2>By weekday</h2>
                    <p>
                      Average views a day.{" "}
                      {bestWeekday.avg > 0 ? `${bestWeekday.label} is your strongest.` : ""}
                    </p>
                  </div>
                </header>
                <ul className={styles.cols}>
                  {byWeekday.map((w) => (
                    <li key={w.label} title={`${w.label}: ${full(w.avg)} views a day`}>
                      <span className={styles.colValue}>{compactCount(Math.round(w.avg))}</span>
                      <span className={styles.colTrack}>
                        <span
                          style={{ height: `${(w.avg / maxWeekday) * 100}%` }}
                          data-best={w.label === bestWeekday.label && w.avg > 0 ? "" : undefined}
                        />
                      </span>
                      <span className={styles.colLabel}>{w.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className={styles.card} aria-label="Claude tokens">
              <header className={styles.cardHead}>
                <div>
                  <h2>Claude tokens</h2>
                  <p>
                    What the Content Factory&apos;s sessions used to make the videos posted{" "}
                    {rangeLabel.toLowerCase().replace(/^last/, "in the last")}.
                  </p>
                </div>
              </header>
              {tokenStats.reported > 0 ? (
                <dl className={`${styles.totals} ${styles.six}`} data-testid="tokens">
                  <div>
                    <dt>Tokens used</dt>
                    <dd data-testid="tokens-total" title={tokenBreakdown(tokenStats.sum, full)}>
                      {compactCount(tokensUsed)}
                    </dd>
                    <small>
                      {tokenStats.reported} of {tokenStats.posted}{" "}
                      {tokenStats.posted === 1 ? "video" : "videos"} reported
                    </small>
                  </div>
                  <div>
                    <dt>A video</dt>
                    <dd>{compactCount(Math.round(tokensUsed / tokenStats.reported))}</dd>
                    <small>on average</small>
                  </div>
                  <div>
                    <dt>Output</dt>
                    <dd>{compactCount(tokenStats.sum.output)}</dd>
                    <small>tokens Claude wrote</small>
                  </div>
                  <div>
                    <dt>New input</dt>
                    <dd>{compactCount(tokenStats.sum.input + tokenStats.sum.cacheWrite)}</dd>
                    <small>prompt tokens, cache writes included</small>
                  </div>
                  <div>
                    <dt>Cache reads</dt>
                    <dd>{compactCount(tokenStats.sum.cacheRead)}</dd>
                    <small>prompt reused from the cache</small>
                  </div>
                  <div>
                    <dt>Views per 1K tokens</dt>
                    <dd>
                      {tokensUsed > 0
                        ? (tokenStats.views / (tokensUsed / 1000)).toLocaleString("en-GB", {
                            maximumFractionDigits: 1,
                          })
                        : "—"}
                    </dd>
                    <small>views these videos gained in the period</small>
                  </div>
                </dl>
              ) : (
                <p className={styles.foot} data-testid="tokens-empty">
                  No token counts for these videos yet. Sessions report them as they work, so videos
                  made from now on get a count; older ones stay without one.
                </p>
              )}
            </section>

            <CostCard
              videos={data.videos.filter(
                (v) =>
                  shown(v) && v.publishedAt !== null && v.publishedAt.slice(0, 10) >= days.from,
              )}
              allVideos={data.videos.filter(shown)}
              routines={data.routines}
              accounts={data.accounts}
            />

            <section className={`${styles.card} ${styles.tableCard}`} aria-label="Videos">
              <header className={styles.cardHead}>
                <div>
                  <h2>Videos</h2>
                  <p>Every video on the accounts in view, posted through Broadcast or not.</p>
                </div>
                <div className={styles.tableTools}>
                  <label className={styles.search}>
                    <Search aria-hidden="true" />
                    <input
                      type="search"
                      placeholder="Search captions"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                      }}
                      aria-label="Search videos"
                    />
                  </label>
                  <select
                    className={styles.select}
                    aria-label="Sort videos"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value as SortId);
                    }}
                  >
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </header>
              <div className={styles.tableWrap}>
                <table className={styles.table} data-testid="tracking-videos">
                  <thead>
                    <tr>
                      <th scope="col">Video</th>
                      <th scope="col">Posted</th>
                      <th scope="col" className={styles.num}>
                        In period
                      </th>
                      <th scope="col" className={styles.num}>
                        Views
                      </th>
                      <th scope="col" className={styles.num}>
                        Best day
                      </th>
                      <th scope="col" className={styles.num}>
                        Likes
                      </th>
                      <th scope="col" className={styles.num}>
                        Comments
                      </th>
                      <th scope="col" className={styles.num}>
                        Shares
                      </th>
                      <th scope="col" className={styles.num}>
                        Engagement
                      </th>
                      <th scope="col" className={styles.num}>
                        Tokens
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {videos.map((v) => {
                      const a = accountById.get(v.accountId);
                      const e = engagement(v);
                      const title = (v.caption.split("\n")[0] ?? "").trim() || "Untitled video";
                      return (
                        <tr key={v.id}>
                          <th scope="row">
                            <span className={styles.video}>
                              <span className={styles.thumb} aria-hidden="true">
                                {v.thumbnailUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={v.thumbnailUrl} alt="" loading="lazy" />
                                ) : (
                                  <PlatformGlyph platform={platformOf(v.platform)} />
                                )}
                              </span>
                              <span className={styles.videoText}>
                                {v.permalink ? (
                                  <a href={v.permalink} target="_blank" rel="noreferrer">
                                    {title}
                                    <ExternalLink aria-hidden="true" />
                                  </a>
                                ) : (
                                  <span>{title}</span>
                                )}
                                <small>
                                  @{a?.handle ?? "account"}
                                  {v.postId ? ", posted by Broadcast" : ""}
                                </small>
                              </span>
                            </span>
                          </th>
                          <td>
                            {v.publishedAt ? (
                              <time dateTime={v.publishedAt}>
                                {dayName(v.publishedAt.slice(0, 10))}
                              </time>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className={styles.num}>
                            <b>{full(v.rangeViews)}</b>
                          </td>
                          <td className={styles.num}>{v.views === null ? "—" : full(v.views)}</td>
                          <td className={styles.num}>
                            {v.bestDayViews ? compactCount(v.bestDayViews) : "—"}
                          </td>
                          <td className={styles.num}>
                            {v.likes === null ? "—" : compactCount(v.likes)}
                          </td>
                          <td className={styles.num}>
                            {v.comments === null ? "—" : compactCount(v.comments)}
                          </td>
                          <td className={styles.num}>
                            {v.shares === null ? "—" : compactCount(v.shares)}
                          </td>
                          <td className={styles.num}>
                            {e === null ? "—" : `${(e * 100).toFixed(1)}%`}
                          </td>
                          <td className={styles.num}>
                            {v.tokens && v.productionId ? (
                              <a
                                className={styles.tokens}
                                href={`/factory/${v.productionId}`}
                                title={tokenBreakdown(v.tokens, full)}
                              >
                                {compactCount(totalTokens(v.tokens))}
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {videos.length === 0 ? (
                      <tr>
                        <td colSpan={10} className={styles.none}>
                          No videos match.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
        <p className={styles.foot}>
          Numbers update every hour and whenever you open this page. Today counts until midnight.
          Views a video had before Broadcast first saw it aren&apos;t counted as daily views.
        </p>
      </div>
    </>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{full(value)}</dd>
      <small>&nbsp;</small>
    </div>
  );
}

export type { DayTotal };

/** What the routine in view is about, above its numbers (ADR 0010 → Routines). */
function RoutineAbout({
  routine,
  handles,
  timezone,
}: {
  routine: TrackedRoutine;
  handles: string[];
  timezone: string;
}) {
  const facts = [
    `${shortDate(new Date(routine.startsAt), timezone)} to ${shortDate(new Date(routine.endsAt), timezone)}`,
    `${routine.postsPerDay} ${routine.postsPerDay === 1 ? "post" : "posts"} a day`,
    handles.join(", "),
    routine.genres,
    routine.approval === "auto" ? "Posts automatically" : "Each video waits for your review",
  ].filter(Boolean);
  return (
    <section className={styles.routine} aria-label="Routine" data-testid="routine-about">
      <div className={styles.routineHead}>
        <h2>{routine.name}</h2>
        <StatusDot tone={ROUTINE_TONES[routine.status]}>
          {ROUTINE_STATUS_LABELS[routine.status]}
        </StatusDot>
        <Link href={`/routines/${routine.id}`} className={styles.routineLink}>
          Open routine
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
      <p className={routine.about ? undefined : styles.routineQuiet}>
        {routine.about ||
          "No description yet. Its template's description or the planner rules would show here."}
      </p>
      {routine.total ? (
        <p className={styles.routineOutcome} data-testid="routine-about-outcome">
          {outcomeLine(routine.counts, routine.total)}
          {NOT_POSTED_STATUSES.some((s) => routine.counts[s]) ? (
            <>
              {" "}
              <Link href={`/routines/${routine.id}`} className={styles.seeWhy}>
                See why
                <ArrowRight aria-hidden="true" />
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      <ul className={styles.routineFacts}>
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
        {routine.tags.map((t) => (
          <li key={`tag:${t}`} className={styles.routineTag}>
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}
