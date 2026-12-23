# ADR 0015: Videos with music and no voiceover

Status: Proposed (2026-12-23) · Builds on [ADR 0007](0007-content-factory.md),
[ADR 0009](0009-routines.md) and [ADR 0014](0014-post-rules-and-carousels.md)

## Context
Matthew wants a campaign whose videos have background music and on-screen text, and no voiceover.
Every video needed a voice: a draft couldn't start without one and a plan with none was refused.

## Decision
- **"None" is an entry of the voice library** (`factory_voices.key = 'none'`, migration 0045), not a
  new column. An empty `voice_key` keeps meaning "not chosen yet", and every place that shows, saves
  or compares a voice works unchanged, so Posts can compare music-only videos with voiced ones.
- **It is opt-in.** A routine with no voices ticked still means "any real voice". Avatars can't use it.
- **The brief says it plainly:** `video.voiceover` is false and `video.voice` is null.
- From Claude: `voices: ["none"]`, or `--music-only`.

## Consequences
- video-editor's `broadcast-factory` skill has to know `voiceover: false`.
- Music is still baked into the file, so its credit stays in the caption.
