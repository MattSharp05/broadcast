# ADR 0014: Rules per post, image carousels, and routines set from Claude

Status: Accepted (2026-12-23) · Tickets BC-66, BC-67, BC-68 · Builds on
[ADR 0005](0005-uploads-and-content-api.md), [ADR 0007](0007-content-factory.md) and
[ADR 0009](0009-routines.md)

## Context
Matthew wants to start a routine from an account on the Workflow tab ("5 a day from now until this
date"), say what each post of the day is ("the first is 3D, the second 2D, the third 3D"), see the
schedule before saving, post image carousels as well as videos, and ask a Claude session to set a
routine up.

## Decision
- **Rules per post of the day.** A routine's config gains `pattern`: one rule per post of the day
  (`format`, `look` 2D/3D, `styles`, `genre`, `note`). `layoutSlots` numbers each day's posts and
  the number is stored on the slot (`routine_slots.post_of_day`), so a first day that starts late
  keeps its rules (the 13:00 post is still post 3). A pattern shorter than the day repeats; an empty
  one means routines work as before. The planner's brief carries each slot's rule and `planIssues`
  refuses a plan that breaks one. 2D or 3D is a fixed list (`domain/factory/looks.ts`).
- **A carousel is media with slides.** `media_assets.slides` (2–20 of `{path, width, height, bytes,
  alt}`) is set for a carousel and null for a video; `storage_path` and `thumbnail_path` are the
  first slide. Posts, queues, cleanup and stats stay as they were. `productions.format` says what a
  Factory item is.
- **Publishing.** `SocialProvider.createCarouselContainer` makes one container per slide, then the
  carousel's. Only the carousel's id is saved and only it is published, so the rules against
  posting twice are unchanged; slides from a crashed tick expire unused at Instagram.
- **One shape.** Instagram crops every slide to the first one's shape, so Broadcast refuses mixed
  shapes. Add content crops to one shape in the browser and converts to JPEG; the APIs take JPEGs.
- **Factory carousels** have no voice, music, avatar or cover. The render checkpoint takes `slides`
  instead of `upload`, and the Reel checks are replaced by one check of the images.
- **Routines from Claude.** `GET` and `POST /api/routines` take the content API key. A request makes
  and plans a routine; approving the plan stays on the dashboard, as in ADR 0009, so a key can't
  start making or posting anything. Avatars and budgets can't be set there, because they spend money. The key
  may also come in `X-Api-Key`, so an environment can add it without touching factory tokens.

## Consequences
- Only Instagram: Broadcast has no TikTok connection, so TikTok slideshows wait for one.
- The planner and the video sessions live in video-editor: its `broadcast-factory` skill has to know
  rules and carousels.
- Instagram gives carousels no watch time or skip rate; those stay empty in Insights.
