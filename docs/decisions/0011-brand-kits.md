# ADR 0011: Brand kits, the guided brand set-up and profile kits

Status: Accepted (2026-12-13) · Epic "Brands: brand kit, guided set-up and profile kits" (BC-47…BC-53) ·
Builds on [ADR 0007](0007-content-factory.md) (runner, factory tokens) and
[ADR 0009](0009-routines.md) (scoped tokens per kind of session)

## Context
Matthew wants to create a **brand first** and then its accounts. A brand carries its name, colours,
logo and profile picture, voiceover and the rules every video for it follows. Claude helps him
decide each of these and gives him what he needs to set up the profiles on Instagram, TikTok and
YouTube (YouTube posting is being connected separately; the profile kit must be ready for it).

The Explainer Playbook programme (video-editor `lab/playbook/README.md`, Ch 4, decided
2026-12-13) fixed what a brand kit holds: name, mark/logo with the profile-picture crop, a palette
with a role per colour, two typefaces, treatments for titles, backgrounds, icons, graphs,
animation, transitions and audio, a signature, and a never-list. Accounts inherit it; every
factory session gets it as tokens; **the brand overrides the style pack** (the pack sets the
rendering technique; the brand's colours, fonts, signature and never-list win).

Matthew's answers (2026-12-13): logos are drawn in code (no paid image generation for now); **no
Claude API calls from Broadcast**: the guided set-up runs as Claude Code sessions like the
factory; only new brands get a kit (existing brands are left as they are); the voiceover belongs
to the brand; avatars stay per account and are out of scope.

## Decision
- **Brand kits live in the database, the schema in the repo.** A brand is data Matthew edits in
  the dashboard, so it is stored in Supabase: `brands` gains `idea`, `promise`, `kit` (jsonb),
  `kit_version` (bumped on every change) and `voice_key` (→ `factory_voices`). The shape of `kit`
  is code: `src/lib/domain/brand-kit.ts` (`BrandKit`, `parseBrandKit`, `brandKitIssues`), unit
  tested. It checks hex colours, one colour per role (`ink`, `paper`, `muted`, `signal`, `second`,
  `problem`), text contrast ≥ 4.5:1 and graphics ≥ 3:1 against `ink`, two typefaces from an
  allow-list of open-licence fonts, and lengths. A brand is **ready** when the required parts are
  filled (computed, not stored). An empty kit is valid: existing brands keep working as today.
- **Assets in Storage.** `brand_assets` (workspace_id, brand_id, kind `logo` | `profile_picture` |
  `banner`, platform nullable, format `svg` | `png`, width, height, storage_path, `chosen`) in the
  private `brands` bucket (svg and png, added with the set-up in BC-50) under `brands/<brand_id>/`. The dashboard serves short-lived
  signed URLs for previews and downloads.
- **The guided set-up is a series of Claude Code sessions, not a chat.** `brand_setup_steps`
  (brand_id, step, status `pending → running → waiting → approved` or `failed`, `options` jsonb,
  `picked` jsonb, `note`, `attempt`, `session_url`). Steps in order: `name` (names + promise),
  `palette`, `type`, `logo`, `voice`, `rules` (treatments, signature, never-list), `profiles`
  (profile kits). Each step fires the factory's routines trigger with a **brand-scoped factory
  token** (`factory_tokens.brand_id`; exactly one of production, routine or brand per token, so a
  brand token can't call the factory or planner APIs and vice versa) and this payload:

  ```
  Broadcast brand set-up step. Follow .claude/skills/broadcast-factory/SKILL.md (Brand set-up).
  BROADCAST_URL=… BROADCAST_TOKEN=bcf_… BROADCAST_BRAND_ID=<id> STEP=palette NOTE=… (redo only)
  ```

  The session reads `GET /api/brands/{id}/setup/brief` (idea, kit so far, every earlier pick and
  note, the voice library, style packs, platform limits), draws its options in video-editor
  (palettes with measured contrast and a preview frame, type pairs on a sample title, logos as SVG
  rendered at profile-picture size), uploads previews and assets through
  `POST /api/brands/{id}/setup/uploads` (signed upload URLs) and posts 2–5 options to
  `POST /api/brands/{id}/setup/options`. Broadcast checks each option against the kit schema and
  refuses bad ones with every issue. Matthew picks one (or writes a note for a redo); **the pick
  is written into the brand kit at once** and the next step fires. Every step can be edited by
  hand on the brand page afterwards. In the Sandbox a **fake set-up runner** posts canned options
  at once, so scenarios, e2e and production QA need no session.
- **Profile kits are computed from the kit plus one written step.** `src/lib/domain/profile-kit.ts`
  holds each platform's limits (handle and bio lengths, picture and banner sizes). The `profiles`
  step writes into the kit (`kit.profiles`, checked against those limits) per platform: handle suggestions, a bio within the limit (the promise in one line),
  a link line and the first-posts advice; the pictures are crops of the chosen logo at each
  platform's size. The brand page shows the kit with copy and download buttons and a set-up
  checklist. Nothing is created or changed on the platforms: Broadcast still never creates
  accounts or stores passwords.
- **Accounts start from a brand.** The Add account wizard picks the brand first and pre-fills the
  handle suggestion and description from that platform's profile kit.
- **Factory videos follow the brand.** The factory brief gains `video.brand` (name, promise, kit,
  kit_version, voice). A new production for an account whose brand has a voice defaults to that
  voice. The delivered media's recipe keeps `brand_id`, `brand_kit_version` and a snapshot of the
  kit, so later edits never change what an old video says it followed. The video-editor side
  (token lint, contrast, flashing and safe-area checks against the kit) is built in video-editor
  under the playbook programme (Ch 4), not in this epic.

## Consequences
- One new trigger payload kind on the existing routine: no new secret, no API key, no cost beyond
  Matthew's Claude plan. While the routine isn't configured, the brand page shows the payload as
  a prompt to paste, like the factory.
- video-editor's `broadcast-factory` skill gains a "Brand set-up" section (BC-53).
- YouTube appears in profile kits before Broadcast can post there; the platform list for kits is
  separate from the `platform` enum used for connected accounts.
- New tables follow the conventions: workspace_id + composite FK to `brands`, RLS with
  `allowed_user_all` for `brand_setup_steps` and `brand_assets`, explicit grants, added to
  `ALL_TABLES`.
