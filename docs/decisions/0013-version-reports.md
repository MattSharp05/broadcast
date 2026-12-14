# ADR 0013: Version reports, the skip rule, step runs and cost metrics

Status: Accepted (2026-12-13) · Tickets BC-54…BC-57 · Builds on [ADR 0008](0008-studio.md),
[ADR 0009](0009-routines.md) and [ADR 0010](0010-tracking.md) · Source: video-editor
`lab/playbook/README.md` (Ch 2, 6, 8, 9, 10, 12) and `lab/playbook/contracts.md`

## Context
The Explainer Playbook upgrade moves the book's human gates into automated checks: video-editor's
`qa.py` measures each render (pacing, timing, sync, sound, script, facts, visual), a fresh
reviewer scores review stills on a 0–2 rubric, and each session counts its own fixes. Matthew
wants Broadcast to keep these per version, show them on the video, skip a routine video that still
fails after its fix passes, and see in Tracking what videos cost and how much of their making went
on fixes.

## Decision
- **Reports per version.** `production_versions` gains `qa`, `visual_score`, `stills`,
  `revisions` and `self_review` (jsonb, set at insert like every version fact, so the 0015
  immutability trigger already guards them); the contact sheet uses the existing
  `contact_sheet_path`. The pure parser (`src/lib/domain/factory/reports.ts`) refuses a field of
  the wrong shape (`422 bad_report`), drops bad entries inside one, cuts long text, and recomputes
  the rubric's total and `passed` (all seven criteria, ≥ 12, no 0) instead of trusting the session.
  An unknown QA category is kept as `other` rather than dropped, since it may be a fail.
- **Skip rule (Ch 2).** In `nextForBuild`, a ready routine video whose render has any failing
  `qa` record and whose `review.passed` is false becomes `skip`: the slot is `skipped` with the
  failing ids, never redone or posted. Other failed reviews keep the single redo (ADR 0009).
- **Step runs.** `production_step_runs` records every run of a step (`first`, `redo` — Matthew's
  redo or rework, or a routine retry — and `revise`) with its start, end and outcome, written by
  the engine (`fireStep`, the one-session hand-over, checkpoints, failures) and by revise batches.
  Starting a run closes an older open run of the same step as failed. Runs that never hear back
  stay open and don't count.
- **The reports page** (`/factory/[id]/reports`, a route rather than a drawer so it can be linked
  from the video, its card, Posts and a routine slot): checks per version grouped by category,
  failing first; the rubric and the self-review; review stills and contact sheets (signed for
  30 minutes); the revision log (`revisionLog`: runs, reworks, QA fails, the session's counts, the
  slot's end); the cost. Sections are a list (`REPORT_SECTIONS`); "Snapshots" and "Readings" are
  empty slots for Insights.
- **Cost metrics (Ch 12).** `tracking_video_costs` (security invoker) gives each posted Factory
  video its paid generation (as the budget counts it), render attempts (render and revise runs, at
  least its versions) and step time, all and on fixes. Pure `costSummary`, `costsByRoutine` and
  `revisionWarnings` (`src/lib/domain/costs.ts`): revision share = redo + revise time ÷ all
  timed step time; a warning when a routine's or account's newest three timed videos are each
  above 30%. Tokens are shown as tokens (no per-model price table); USD is paid generation.
- **Hashtags (Ch 10).** Ready to post refuses more than 5 hashtags on Instagram (pack and caption
  counted together); a pack still stores up to 30 and other platforms keep 30. Amends ADR 0008's
  "≤ 30 hashtags".

## Consequences
- Videos made before this have no reports and no step runs: their pages say so, and Tracking
  shows "—" for their time on fixes.
- In the Sandbox the fake runner answers at once, so its runs take 0 s; the scenarios
  (`factory-qa-checks`, `factory-reports`, `routine-skipped`, `tracking`) seed timed runs.
- video-editor's `broadcast-factory` skill sends the report fields with each render and revise.

## Amendment (2026-12-14, BC-61): checks from the video-editor rule audit
Source: video-editor `lab/playbook/rule-audit.md` → "Broadcast ready-to-post and plan checks" and
video-editor `CLAUDE.md` → Rules (AI disclosure, one persona per video, sound rights).
- **Grading stays pass/fail.** Every ready-to-post check blocks Mark ready; there is no warning
  level, so the new ones fail too: a hashtag that repeats a caption word (`hashtag_repeats`; credit
  lines and the caption's own hashtags aren't caption words), the account's AI disclosure on avatar
  videos (`ai_disclosure`, from the existing `social_accounts.ai_label_done` / `ai_bio_done`, now
  also ticked on the Accounts page), and NonCommercial credits on an account tagged **Commercial**
  (`nc_credits`; the tag is matched ignoring case and is a suggested tag). No migration: the
  disclosure columns existed (0010) and "commercial" is an account tag.
- **Account checks don't redo renders.** When `ai_disclosure` or `nc_credits` fails, Mark ready
  throws `account_not_ready`; a routine fails the slot with the reason instead of its one redo.
- **One render, one persona.** `queueContent` (every path that makes posts) refuses a render on a
  second avatar account (`persona`), counting earlier posts of the same media (removed ones aside).
  An avatar account is one with `avatars.account_id`. Two separate uploads of the same file aren't
  recognised (no content hash).
- **Upload limits** live in `src/lib/domain/factory/upload-limits.ts`: the proxy ≤ 15 MB (as
  before, now with its size in the refusal) and the face proxy's master reference `image` ≤ 2 MB
  (`422 reference_too_large`, before any charge; data URIs and `storage:` files are measured, other
  URLs aren't).
- **Planner hook ≤ 12 words** (`HOOK_WORDS_MAX`, one constant for `planIssues` and the hook rules).
- **`visual_score` disagreement.** The recomputed `passed` was already kept; the session's own
  word is now stored as `claimed_passed`, and a disagreement is logged in the activity and shown on
  the reports page rather than refused (the render is still kept and reviewable).
- Scenarios: `factory-ready-compliance`, `add-content-personas`.
