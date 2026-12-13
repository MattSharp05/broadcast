# ADR 0012: Insights (snapshots at fixed ages, rates, readings for the planner)

Status: Accepted (2026-12-13) · Builds on [ADR 0009](0009-routines.md) and
[ADR 0010](0010-tracking.md) · From The Explainer Playbook ch 10 (video-editor `lab/playbook`)

## Context
Tracking (ADR 0010) answers "how is the studio doing": daily views for every video on the
accounts. It can't compare one video with another fairly, because a 2-day-old video and a
2-week-old one are at different points of their curve, and it doesn't say which hook techniques,
structures or styles work. Matthew chose (2026-12-13, Ch 10) a separate seventh tab that compares
videos at the same age with rates from raw counts, plus a learning loop: a session writes a
reading per video at each age, and the routine planner reads them. No A/B testing.

## Decision
- **Snapshots, not curves.** `post_snapshots` keeps a Broadcast post's lifetime counts as the
  hourly video sync saw them when the post first passed **24 h, 72 h, 7 d and 28 d**
  (`dueSnapshotAges`, `src/lib/domain/insights.ts`), with `captured_at`; one row per post and age,
  never overwritten. An age is skipped when the sync first sees the post well past it (6 h after
  24 h … 2 days after 28 d), so a late snapshot never passes for an on-time one. Only Broadcast's
  own posts are snapshotted: they carry the recipe (technique, structure, style, routine).
  The older `post_metrics` (1 h … 7 d, for Posts' "compare at the same age") stays as it is.
- **Rates are computed, never stored**, each with its denominator named: watch % (avg watch ÷
  video length), skip rate (per view), sends per reach, likes per reach, follows per 1,000 views,
  views per viewer (views ÷ reach). A missing number or a zero denominator is "n/a".
- **What the data supports today.** Instagram's sync stores views, reach, likes, comments, shares
  and saves, so sends per reach, likes per reach and views per viewer work for live posts. Watch
  time, skip rate and follows aren't fetched (`avg_watch_s`, `skip_rate`, `follows` columns are
  ready and null), so watch %, skip rate and follows per 1,000 views show "n/a" until the provider
  fetches `ig_reels_avg_watch_time` and the skip and follow metrics (a later ticket, checked live
  with the tester account).
- **The tab.** `/insights`: pick an age; a table of every video at that age with its technique,
  structure, style, raw views and reach and the six rates; medians by hook technique, structure,
  style or routine; the readings. Tracking is unchanged.
- **Readings.** `post_readings` holds one reading per snapshot: `observed` and `hypotheses`
  (≤ 6 lines of ≤ 300 characters each), validated by the pure `parseReading`, which refuses causal
  claims ("caused", "drove", "because of", "made it go viral"). Once a day (`insights_runs`, real
  time), when snapshots wait for a reading, the tick's `insightsReadings` step fires one session
  through the routines trigger with an **insights-scoped factory token**
  (`factory_tokens.insights`; the scope check is now exactly one of production, routine or
  insights). The session reads `GET /api/insights/due` and posts `POST /api/insights/readings`
  (docs/factory-api.md → Insights readings). "Write readings now" on the tab runs it at once. In
  the Sandbox a fake runner writes canned, non-causal readings, so scenarios and e2e need no
  session.
- **The planner reads them.** The routine plan brief gains `insights`: the latest 20 readings and
  median watch %, skip rate and sends per reach at 7 d by technique, structure, style and routine.
  The planner prefers what they favour but still rotates; a house rule changes only on repeated
  evidence.

## Consequences
- New tables follow the usual rules (workspace_id with composite FKs, RLS `allowed_user_all`,
  explicit grants); Sandbox rows go with its posts when the Sandbox resets.
- Snapshots start when this ships: older posts have none, and a post the sync never sees within an
  age's window has no snapshot for that age.
- Until the Instagram adapter fetches watch time, skips and follows, half the rates are "n/a" for
  live posts; the scenarios fill them so the page can be tested whole.
- The video-editor skill (`broadcast-factory`) needs an "Insights readings" section for
  `STEP=insights`.
