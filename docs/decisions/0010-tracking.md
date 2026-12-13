# ADR 0010: Tracking (views for every video on the accounts, by day)

Status: Accepted (2026-12-01)

## Context
Matthew wants one page for video performance: total views and, above all, **daily views** (views
gained that day), with the average day, the best day and other insights, filterable by period,
platform and account. It must cover every video on the connected accounts (not only the ones
Broadcast posted) and TikTok and YouTube once those connect. Stats used to be refreshed on a slow
age-based schedule per post (`collectStats`), so numbers lagged.

## Decision
- **Two tables.** `platform_videos`: one row per video on an account (`unique(account_id,
  external_id)`), its lifetime counts, and `post_id` when Broadcast posted it.
  `platform_video_days`: one row per video per local day with the lifetime counts that day and
  the gains (`views_gain`, …) since the day before, plus `measured` (false for days filled in).
  Both have `workspace_id`, RLS (`allowed_user_all`) and explicit grants.
- **Gains, not snapshots.** The pure `dayRows` (`src/lib/domain/tracking.ts`) turns the previous
  row and today's lifetime counts into day rows. A missed stretch (≤ 31 days) is spread evenly
  with `measured = false`. A video seen for the first time counts in full only when it was
  published at most a day ago; otherwise its first gain is null, so an old video never shows up
  as one huge day.
- **Provider.** `SocialProvider.listVideos?(account, {limit})` returns the account's recent videos
  with counts (Instagram: `/{ig-user}/media` with insights through field expansion; the fake
  provider: its published containers). It is optional: a provider without it (TikTok and YouTube
  until they add it) falls back to `getMediaInsights` on Broadcast's own posts, so their numbers
  appear as soon as they connect and get better when `listVideos` lands.
- **Freshness.** The scheduler tick has a `syncVideos` step: up to 3 accounts not synced in the
  last hour (`social_accounts.videos_synced_at`), with a back-off after a failure
  (`videos_retry_at`). Opening Tracking also syncs accounts older than 15 minutes, and Refresh
  forces it (a server action, 25 s budget). Writes go through the service-role client after the
  owner check.
- **Reads.** Two security-invoker RPCs: `tracking_daily` (gains per day per account) and
  `tracking_video_gains` (gains in the range and the best day per video). Summaries (today,
  yesterday, average of full days, best day, last 7 days, streak, change against the period
  before, engagement) are pure functions in `src/lib/domain/tracking.ts`.
- **Posts a day.** `tracking_posts` (migration 0022) counts the videos each account published per
  local day (workspace timezone), from `platform_videos`, so it covers the same videos as the
  views. The page shows it as a chart metric, in each day's tooltip, and as a total with its
  average over full days.
- **Views a video.** The average lifetime views of the videos in view posted in the period
  (`viewsPerVideo`), with the median beside it, since one viral video can pull the average far
  above the typical one. Videos whose counts haven't been fetched yet are left out.
- **Routines.** A video belongs to a routine through Broadcast's post: the routine slot that
  posted it, else the Factory video behind it (`productions.routine_id`).
  `tracking_video_routines` (migration 0024) lists them, and `tracking_daily` and
  `tracking_posts` group by routine too (null outside one), so a routine filters every figure
  like an account does. The filter offers routines with tracked videos or running now, plus "Not
  from a routine". With one chosen, a card at the top says what it's about (`routineAbout`: its
  template's description, else the start of its planner rules), its dates, cadence, accounts,
  genre mix, approval and tags, and links to it.
- **Tokens.** Claude Code sessions in video-editor make the Factory's videos, and each one's
  transcript records the tokens of every API response. A Stop/SessionEnd hook there
  (`scripts/claude-usage-hook.mjs`) sums them per model and posts the running total to
  `POST /api/factory/{id}/usage` with the session's factory token; `factory_usage` keeps one row
  per video, session and model, replaced on each report. `tracking_video_tokens` (migration 0023)
  sums them per post, so Tracking shows tokens per video (and links to it), a period total with
  the average a video, and views per 1K tokens. Totals include cache reads and writes; the
  breakdown is in each figure's tooltip. Only videos made after the hook is installed get counts:
  the server can't read past sessions. The routine planner's tokens aren't counted (it makes no
  single video).
- **Costs (2026-12-13, [ADR 0013](0013-version-reports.md)).** A "Cost and revisions" card: cost
  a published Factory video (paid generation in USD, Claude tokens beside it), time on fixes (redo
  and revise step time ÷ all step time), renders a video, the same per routine, and a warning when a
  routine's or account's last three videos each spent over 30% of their time on fixes
  (`tracking_video_costs`, migration 0042; pure maths in `src/lib/domain/costs.ts`).
- **Scenario.** `tracking` seeds three Sandbox accounts with 90 days of history from the fake
  insight curve, so a sync agrees with the history.

## Consequences
- The page is only as fresh as the last sync; on Hobby the tick runs every minute, so an hour is
  the worst case without opening the page.
- Instagram reports lifetime counts only, so daily numbers are differences between syncs, and a
  day's number can keep growing until the day ends.
