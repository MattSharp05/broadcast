# Factory API (for Claude sessions in video-editor)

How a Claude Code session makes one step of a Content Factory video (ADR 0007). The dashboard
starts the session through the routines API; the session reads the brief from Broadcast, does
the step in `video-editor`, and posts the result back. Sessions are stateless: everything they
need is in Broadcast's database and the project folder (`projects/<project_slug>/`).

The video-editor side follows `.claude/skills/broadcast-factory/SKILL.md`.

## What a session is given
The routine's fire payload (or the prompt Matthew pastes) has these lines:

```
Broadcast Content Factory step. Follow .claude/skills/broadcast-factory/SKILL.md.
BROADCAST_URL=https://broadcast-iota-murex.vercel.app
BROADCAST_TOKEN=bcf_live_…
BROADCAST_VIDEO_ID=<production id>
STEP=script
NOTE=shorter hook            (only on a redo)
BATCH=<review batch id>      (only on STEP=revise)
```

`STEP` is one of the pipeline steps below; `insights` (the daily readings session, see "Insights
readings"); `revise`: answer a batch of Matthew's notes on a
version with a new version (see "Versions and revise"); or, for a routine (ADR 0009), `all` (run
every step of the video) or `plan` (write a routine's briefs). See "Routines".

`BROADCAST_TOKEN` is a **factory token**: scoped to this one video, valid for 24 hours, stored by
Broadcast as a hash only. It is not the content API key and never a provider key (fal and the
others stay in Broadcast; see "Generation proxy"). Every request sends
`Authorization: Bearer $BROADCAST_TOKEN`. A token for another video gets 403; an expired or
unknown one gets 401.

Errors are JSON `{"error": "<code>", "message": "<what to do>"}`.

**Intent.** `progress`, `checkpoint`, `fail` and `versions` take an optional `intent`: one line
saying what you are doing and why ("Re-timing the title so it lands on the beat"), at most 160
characters (longer is cut). Each one is shown in the video's activity feed with the step and your
session link. Send one on every call.

## Steps
`idea → script → style → visuals → face_quote (avatar videos only) → render`. Each step is
`running` while the session works, then `waiting` (Matthew approves on the page) or approved at
once on autopilot. Approving a step starts the next one in a new session. A session only ever
works on `STEP`.

## Endpoints

### `GET /api/factory/{id}/brief`
Everything the step needs:

```json
{
  "video": {
    "id": "…", "title": "How tides work", "idea": "…", "style": "realistic-3d",
    "project_slug": "how-tides-work-1a2b3c", "account": "@maya.explains",
    "use_avatar": true, "avatar": { "name": "Maya", "version": 1, "profile": { "…avatar.json…": "" } },
    "face_model": { "key": "fal-kling-avatar-std", "fallback": "placeholder", "price_usd_per_s": 0.0562, "max_s": 300 },
    "voice": { "key": "design-m2", "label": "…", "model": "Qwen3-TTS-12Hz-1.7B-Base", "sample_url": "https://…/factory/voices/design-m2.mp3", "credit": "Voice: AI (Qwen3-TTS)" },
    "music": { "key": "floating-cities", "title": "Floating Cities", "artist": "Kevin MacLeod", "licence": "CC BY 4.0", "credit": "Music: …", "source_url": "https://incompetech.com/…" },
    "brand": { "id": "…", "name": "How It Works", "promise": "One mechanism a minute", "kit": { "palette": { "ink": "…", "signal": "…" }, "typefaces": { "headline": "Space Grotesk", "body": "Inter" }, "treatments": { "titles": "…" }, "signature": "…", "never": ["…"] }, "kit_version": 4, "color_roles": { "signal": "The one thing to notice right now" }, "voice": "design-m2", "rule": "The brand overrides the style pack: …" },
    "script": { "version": 2, "hook": "…", "lines": [{ "id": "l1", "text": "…", "slot": "hook" }] },
    "style_compare": { "candidates": ["luminous-3d"], "options": [{ "key": "luminous-3d", "label": "Luminous 3D", "suits": "…", "signature": "…" }] }
  },
  "step": { "name": "render", "attempt": 2, "note": "warmer voice" },
  "outputs": { "idea": { }, "script": { }, "style": { }, "visuals": { }, "face_quote": { } },
  "reworks": [{ "target": "voice", "ref": null, "note": "warmer", "status": "running" }],
  "face_clips": [{ "slot": "hook", "job_id": "…", "status": "completed", "output_url": "…", "kept": true }],
  "budget": { "spent_video_usd": 0.84, "spent_month_usd": 2.04, "cap_video_usd": 4, "cap_month_usd": 50, "remaining_usd": 3.16 },
  "versions": [{ "id": "…", "number": 2, "url": "https://…signed, 2 h…", "duration_s": 58.4, "fps": 30, "git_sha": "3f2c1ab", "made_by": "render" }],
  "batch": {
    "id": "…", "version_number": 2,
    "notes": [
      { "id": "…", "number": 1, "kind": "moment", "t_s": 3.2, "frame": 96, "box": null, "text": "Title lands late", "crop_url": "https://…" },
      { "id": "…", "number": 2, "kind": "region", "t_s": 12.5, "frame": 375, "box": { "x": 0.1, "y": 0.6, "w": 0.4, "h": 0.2 }, "text": "Make this label bigger", "crop_url": "https://…" },
      { "id": "…", "number": 3, "kind": "general", "t_s": null, "frame": null, "box": null, "text": "Music a little quieter", "crop_url": null }
    ]
  }
}
```

`brand` is the target account's brand kit (ADR 0011), or `null` when that brand has no kit yet.
**The brand overrides the style pack:** the pack sets the rendering technique; the brand's colours
(each used only for its role's job in `color_roles`), typefaces, signature and never-list win.
A new video for that account starts with the brand's voice. The delivered video's recipe keeps
`brand: { id, kit_version, kit }` as it was at delivery.

`versions` lists every kept version, newest first; `url` is the 720p proxy when there is one, else
the full file (signed, valid 2 hours; `null` once a version is pruned). `batch` is the open review
batch (only while one is open, so on `STEP=revise`): its notes are on version `version_number`.
`frame = round(t_s × fps)` of that version; `box` is normalised 0–1 from the top left. `crop_url`
is the frame Matthew pointed at, as he saw it in the browser (JPEG).

`voice.key` names a voice in video-editor's `lab/voice-picker/library/voices.json` (its reference
clip and text); the session clones every line from that clip, so the video sounds like the sample.
A new voice in `factory_voices` needs its reference clip added there under the same key.

`face_clips` lists the paid clips already made. **On any rework other than an avatar slot, reuse
them and keep each avatar slot's audio exactly as it was**: the proxy returns the kept clip for a
slot whatever idempotency key is sent, so nothing is generated or charged again.

### `POST /api/factory/{id}/progress`
`{"step": "render", "progress": 60, "message": "Rendering scene 3 of 5."}` → `204`. Shown as the
progress bar. Send it every minute or so on long steps.

### `POST /api/factory/{id}/assets`
`{"name": "s1.jpg", "content_type": "image/jpeg"}` → `{"path": "storage:…", "upload_url": "…"}`.
`PUT` the file to `upload_url` (no auth header; the URL is signed, valid 2 hours). Use the
returned `path` in a checkpoint (`frames`, `stills`), or as an `image`/`audio` for the
generation proxy when a data URI would be over 3 MB. Images: JPEG only; audio: `audio/wav`,
`audio/mpeg`; video: `video/mp4`.

### `POST /api/factory/{id}/checkpoint`
`{"step": "<STEP>", "output": { … }}` → `{"status": "waiting" | "approved", "next_step": "…" | null}`.
Outputs per step (extra fields are kept):

| Step | `output` |
|---|---|
| `idea` | `{"title", "brief", "audience", "hook"}` |
| `script` | `{"version", "hook", "hook_technique"?, "visual_hook"?, "promise"?, "structure"?, "lines": [{"id", "text", "slot"?}]}` (`slot` marks avatar cut-in lines; `hook_technique` and `visual_hook` are the chosen hook pair's ids from `src/lib/factory/hook-types.data.ts`, `promise` the id of the line that pays the hook off, `structure` the script structure's id from `src/lib/factory/structures.data.ts`; each id is kept to 60 characters) |
| `style` | `{"frames": [{"url", "caption", "style"?, "recommended"?}]}`: one frame, or when comparing (`video.style_compare`) the **same beat** in 2–3 styles, one frame each with its `style` key and one `recommended` |
| `visuals` | `{"stills": [{"url", "scene", "caption"}], "cards"?: [{"scene", "text", "seconds", "still"}]}` (`scene` ids `s1`…, used by "redo a scene"; `cards` is the storyboard, below) |
| `face_quote` | `{"model", "slots": [{"slot", "seconds"}], "quote": {"model", "seconds", "baseUsd", "rerollUsd", "totalUsd", "free"}}`, from `gen_face.py quote` |
| `render` | `{"upload": "<path from /assets>", "proxy"?: "<path from /assets>", "git_sha", "duration_s", "fps"?, "loudness_lufs"?, "true_peak_db"?, "face_share", "imagery_credits": ["Earth imagery: NASA."], "caption_options"?: ["…"], "qa"?, "visual_score"?, "stills"?, "contact_sheet"?, "revisions"?}` (the last five: the version report, below) |

For `render`, upload the final MP4 through `/assets` first (`content_type: "video/mp4"`); Broadcast
checks it like any Reel (9:16, MP4, ≤ 50 MB), stores it with the video's **recipe** (style, avatar
and version, face model, face share, voice, music, hook, hook technique and opening picture, structure,
script version, cost) and drafts caption
options with the credit lines. `git_sha` (required, `git rev-parse HEAD` after committing the
film) and the optional `proxy` (a 720p MP4 ≤ 15 MB, also through `/assets`; a larger one is
`422 proxy_too_large` with its size, before the render is stored) are kept with the
version; `loudness_lufs` / `true_peak_db` come from `ffmpeg … ebur128` and feed the ready-to-post
checks. Each render becomes a new numbered **version** (see below). Do **not** queue it: posting
happens only from the dashboard.

### Version reports (BC-54, playbook Ch 2, 6, 8, 9)
The render checkpoint's `output` and `POST /versions` both take these optional fields. Broadcast
keeps them **per version** (they never change after), shows pass/warn/fail chips on each version
and everything on the video's **reports page** (`/factory/{id}/reports`, opened from the video,
its card on the Content Factory page, the Posts page, and a skipped or failed routine slot):

```json
"qa": [{"id": "timing.lastWord", "category": "timing", "status": "fail",
        "measured": "0.1 s before the end", "threshold": "≥ 0.5 s", "note": "…"}],
"visual_score": {"scores": {"frame0": 2, "safe_area": 2, "contrast": 1, "tokens": 2,
                            "highlight": 2, "script": 2, "facts": 2},
                 "total": 13, "passed": true, "notes": ["…"]},
"stills": [{"url": "storage:factory/…/s01.jpg", "t_s": 1.2, "caption": "frame 0"}],
"contact_sheet": "storage:factory/…/sheet.jpg",
"revisions": {"voice_takes": 3, "renders": 2, "sessions": 1, "fix_passes": 1, "minutes": 54,
              "notes": [{"stage": "render", "reason": "qa timing.lastWord fail: …"}]}
```

- `qa`: the checks of `qa-render.json`, at most 80. A record needs an `id` and a `status`
  (`pass` | `warn` | `fail`); `category` is one of `pacing`, `timing`, `sync`, `sound`, `script`,
  `facts`, `visual` (anything else is kept as `other`); `measured` / `threshold` are strings
  (numbers are turned into strings), `note` ≤ 300. Records without an id or status are dropped.
- `visual_score`: the fresh visual reviewer's 0–2 per criterion. Broadcast recomputes `total`
  and `passed` from the scores: passed = all seven scored, total ≥ 12, none at 0. When your
  `passed` disagrees with your scores (BC-61), the recomputed verdict is kept, your word is stored
  as `claimed_passed`, and the video's activity says so ("The visual score said passed, but its
  scores fail …"); the reports page shows it too. Send the verdict your scores give.
- `stills` (≤ 40) and `contact_sheet`: JPEGs uploaded through `/assets` (`storage:` paths; https
  URLs are kept as they are). The page shows them through short-lived signed URLs.
- `revisions`: the session's own count for this version (Ch 6 revision log). The page shows it
  beside what Broadcast already knows: every step run with its time (first runs, redos with their
  note, routine retries, revise sessions), Matthew's reworks, failing checks per version, and the
  routine slot's end.
- A field of the wrong shape (`qa` not a list, `visual_score` not an object, `contact_sheet` not a
  path…) → `422 bad_report`, before the upload is stored; fix it and post again.

**Comparing styles (BC-41).** `video.style_compare` is set when Matthew asked to compare styles
(the default for a video with no style yet): `style` is then null and the style step shows the same
beat in 2–3 styles that genuinely differ, chosen from `options` (the packs mirrored from
video-editor's styles README), or exactly the `candidates` he ticked. Recommend one from the brief.
He picks with "Use this style" (approves the step) or "Use this, but …", which reruns the style step
for that one style with `NOTE=Use <style>, but <note>`.

**Storyboard (`visuals.cards`, BC-40).** Send the board with the visuals step: one card per beat,
in order, with what happens or is said (`text`, ≤ 280), its length (`seconds`), its scene id and a
still (`url`/`storage:` path). Broadcast replaces the board with them (and bumps `board_rev`).
Without `cards`, Broadcast estimates one card per still (text = caption, seconds = that scene's share
of the script at 2.5 words/s, marked "estimated"). Matthew edits, reorders and approves the board on
the Board tab; approving it approves the visuals step. The brief's `board` is
`{"rev", "approved_at", "cards": [{"position", "scene", "text", "seconds", "still_url", "status"}]}`:
render and revise sessions build from the approved board (Matthew's edits included).

### `POST /api/factory/{id}/fail`
`{"step": "style", "message": "Remotion couldn't load the paper texture."}` → `204`. The page
shows the message and a Redo button.

### `POST /api/factory/{id}/usage`
A session's Claude token totals so far, per model (ADR 0010 → Tokens). Sent by the usage hook,
not by hand:

```json
{"session_id": "…", "step": "script",
 "models": [{"model": "claude-opus-5-5", "input_tokens": 915, "output_tokens": 6120,
             "cache_read_tokens": 431200, "cache_write_tokens": 38800}]}
-> 204
```

Each report replaces that session's earlier one (keyed by `session_id` and `model`), so sending
the running total after every turn never double counts. Tracking shows the totals per video and
for the period; the video's page shows them next to what it spent.

**The usage hook.** `scripts/claude-usage-hook.mjs` in this repo (plain Node, no dependencies)
goes into video-editor as `.claude/hooks/broadcast-usage.mjs`, registered in video-editor's
`.claude/settings.json`:

```json
{"hooks": {
  "Stop": [{"hooks": [{"type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/broadcast-usage.mjs\""}]}],
  "SessionEnd": [{"hooks": [{"type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/broadcast-usage.mjs\""}]}]
}}
```

It reads the session's transcript (and its subagents'), sums the tokens per model (one count per
API response), takes `BROADCAST_URL`, `BROADCAST_TOKEN`, `BROADCAST_VIDEO_ID` and `STEP` from the
session's prompt, and posts the totals here. Sessions without those lines (the routine planner,
anything else in video-editor) are skipped. It never fails the session. Videos made before the
hook was installed have no counts.

## Scheduling (BC-43)
Sessions never schedule. On the video's **Ready to post** tab Matthew marks a version ready, then
**Assign and schedule** creates its one post: the video's account (another account offers "Remake
for …"), at the next free slot (pinned), a pinned time, or the end of the queue. The post carries the
pack's caption plus hashtags, the version's media and `is_ai_generated` for avatar videos; the
version is then the video's chosen one and is never pruned. When the post goes out the scheduler
hands Instagram the pack's cover as `cover_url` (a signed Storage URL); without a cover Instagram
picks a frame.

## Versions and revise (BC-36, ADR 0008)
Every render is kept as a numbered version (v1, v2, …) instead of replacing the last one. The
video's current version is the newest, unless one is already posted or scheduled. Storage (ADR 0008):
posted versions and the one chosen for posting are kept whole; of the others, the newest keeps its
full file and the newest 3 keep their proxy; anything older is pruned after each new version (files
deleted, the row stays with `pruned_at` and its `git_sha`, so it can be rebuilt).

Matthew watches a version on the page, pins notes to moments (`moment`: a time), regions
(`region`: a time and a box) or the whole video (`general`), and sends them as one **batch**. That
starts a session with `STEP=revise` and `BATCH=<id>`; only one batch per video is open at a time.

A revise session: reads `batch` from the brief, extracts each note's exact frame from its version
(`ffmpeg -ss <t_s> -i <url> -frames:v 1`), changes only what the notes ask, renders, uploads the
full MP4 and the proxy through `/assets`, then posts the new version with one answer per note:

### `POST /api/factory/{id}/versions`
```json
{
  "batch_id": "…", "upload": "storage:videos/…", "proxy": "storage:videos/…",
  "qa": [ … ], "visual_score": { … }, "stills": [ … ], "contact_sheet": "storage:…", "revisions": { … },
  "git_sha": "3f2c1ab", "duration_s": 58.4, "fps": 30, "loudness_lufs": -14.2, "true_peak_db": -1.5,
  "intent": "Moved the title in 6 frames and enlarged the label; music left as is.",
  "answers": [
    { "note_id": "…", "verdict": "answered", "reply": "The title now lands on the beat (frame 90)." },
    { "note_id": "…", "verdict": "not_changed", "reply": "The label is the brand font's maximum size at 1080 wide." }
  ]
}
```
→ `201 {"version": "<version id>", "number": 3}`.

- Every note in the batch gets exactly one answer, `answered` or `not_changed` (with the reason in
  `reply`). Missing, duplicate or unknown notes → `422 answers_incomplete` and nothing is saved.
- The upload is checked like a render (9:16, MP4, ≤ 50 MB; the proxy ≤ 15 MB). `git_sha` is
  required.
- The version report fields (`qa`, `visual_score`, `stills`, `contact_sheet`, `revisions`) are
  optional and kept with the new version, as for a render (see "Version reports"); an import's v1
  takes them too.
- A batch of another video → `403 wrong_batch`; a batch that isn't open → `409 batch_closed`.
- The notes get your verdict and reply ("in v3"), the batch is answered, and the activity feed
  shows your intent. Still never queued.

## Import an existing project (BC-44)
For a video-editor project made before the factory (`projects/<slug>/`), a session brings it into
the studio as a video with v1. The call uses the **content API key** (`/dev/api-keys`, the same
`Authorization: Bearer` key as `/api/content`), not a factory token; it never queues anything.

```
POST /api/factory/import
  {"project_slug": "moon-tides-01", "title": "Moon tides", "idea": "<brief.md summary>", "style"?: "realistic-3d"}
  -> 201 {"video_id", "token"}                   token: a factory token for this video (24 h)
  -> 200 {"video_id", "token", "resumed": true}  imported before but v1 never arrived: a fresh token
  -> 409 {"error":"already_imported","video_id"} the project is in the studio with its v1 already
```

The video has no account yet (Matthew picks one before scheduling) and every step is `skipped`
except `render`, which waits for v1. Upload the render (and proxy) through `/assets` with the token,
then post `POST /api/factory/{id}/versions` **without** `batch_id`:
`{"upload", "proxy"?, "git_sha", "fps"?, "loudness_lufs"?, "true_peak_db"?, "imagery_credits"?, "intent"}`
→ `201 {"version", "number": 1}` (`made_by: import`). The render then waits for Matthew like any
render. A video made in the pipeline refuses a version without a batch (`422 bad_batch`).

## Generation proxy (avatar clips)
Provider keys never leave Broadcast. `gen_face.py` with `FACE_VIA=broadcast` sends its paid calls
here; the caps and the job log live here.

```
POST {BROADCAST_URL}/api/gen/face-jobs        Authorization: Bearer {BROADCAST_TOKEN}
  {"video_id","slot","model","idempotency_key","image","audio","prompt","seed","seconds"}
  -> 200 {"job_id","status":"queued|running|completed","quote_usd","reused"?: "same_key|slot_kept"}
  -> 402 {"error":"budget","remaining_usd"}     cap would be exceeded: nothing started
  -> 200 + the existing job if the idempotency_key was seen before (never charge twice)
GET  {BROADCAST_URL}/api/gen/face-jobs/{job_id}
  -> {"status":"queued|running|completed|failed","output_url","cost_usd","error"}
GET  {BROADCAST_URL}/api/gen/models  -> {"default","fallback","models":[enabled models with price, max_s, status]}
```

- `video_id` must be the token's video. `image` and `audio` are data URIs, URLs, or `storage:`
  paths from `/assets`.
- `image` is the avatar's master reference: **at most 2 MB** (BC-61). A larger data URI or
  `storage:` file is `422 reference_too_large`, before anything is charged; send a JPEG of about
  1024 px on the long side. (A URL elsewhere isn't measured.)
- A slot that already has a clip returns that clip (`reused: "slot_kept"`) unless Matthew asked to
  redo that avatar slot on the page (a paid rework, priced before it runs).
- Caps: the per-video cap (Settings, lowered by the avatar's `cost_cap_per_video_usd`) and the
  monthly cap. Over either: `402 budget`, nothing is submitted.
- `output_url` stays valid at least an hour (fal keeps results for an hour); download it at once.

## Hero 3D assets (BC-30)
For a film's focal object (a landmark, a product), a session can propose an AI-generated 3D model
instead of the three.js one. Contract agreed with video-editor's `hero-assets` skill
(`references/broadcast-contract.md`); registry mirrored in `src/lib/factory/mesh-models.json` with `node scripts/sync-mesh-models.mjs` (video-editor is the source of truth).

```
POST /api/factory/hero-proposals
  {"proposal_id","video_id","object","scene","reason","why_generate","on_screen","score",
   "input":{"mode":"image|text","prompt","image"},"suggested_model","estimate_usd","options":[…],
   "stills":[{"label","image"}],"stage":"proposal|comparison"}
  -> 200 {"proposal_id","status":"pending"}   idempotent on proposal_id + stage; a comparison adds its stills
GET  /api/factory/hero-proposals/{proposal_id}
  -> {"stage","status":"pending|decided","decision":null|{"choice","model","budget_usd","notes","reason","decided_at"}}
GET  /api/factory/hero-decisions
  -> [{proposal_id,video_id,object,score,stage,choice,model,cost_usd,reason,decided_at}]   (every decision: the skill learns from it)
POST /api/gen/mesh-jobs
  {"proposal_id","video_id","model","idempotency_key","mode","image","prompt","seed","options"}
  -> 200 {"job_id","status","quote_usd"} · 403 not_approved · 402 budget · 200 + the same job for a seen key
GET  /api/gen/mesh-jobs/{job_id} -> {"status","output_url" (Broadcast's copy of the .glb),"outputs","cost_usd","error"}
```

- Images are a PNG/JPEG data URI (stored by Broadcast), an https URL or a `storage:` path.
- Matthew decides on the production page: Keep three.js, Redo three.js with notes, or Generate with a
  model (each listed with its price and licence). After a comparison: Use generated, Keep three.js,
  Redo, or Generate again. A reason is always required. Autopilot never decides these.
- A mesh job runs only when the proposal's latest decision is `generate` with that model, and the
  server's quote (registry price + options) fits the decision's budget and the caps. The fal input is
  rebuilt from the registry; the client's `fal_input` and `quote_usd` are advisory.
- A result without a `.glb` fails the job. A finished `.glb` is copied into Broadcast's storage, so
  the URL outlives fal's.

## Routines (ADR 0009)
A routine makes many videos over a time frame with no one approving steps. Two kinds of session
take part; the video-editor skill handles both.

### The planner (`STEP=plan`)
"Plan videos" on the routine's page fires:

```
Broadcast routine plan. Follow .claude/skills/broadcast-factory/SKILL.md (Routines: plan).
BROADCAST_URL=https://broadcast-iota-murex.vercel.app
BROADCAST_TOKEN=bcf_live_…          a token for this one routine (24 h); a video's token is refused
BROADCAST_ROUTINE_ID=<routine id>
STEP=plan
```

```
GET  /api/routines/{id}/brief
  -> {"routine": {"name","starts_at","ends_at","timezone","posts_per_day","cadence","approval","tags",
                  "references":[{"url","note"}],"rules","use_avatar","genre_mix":[{"genre","weight"}],
                  "genre_targets":{"brainteaser":8,"explainer":12}},
      "accounts": [{"id","handle","description","tags"}],
      "slots": [{"id","position","account","post_at"}],
      "allowed": {"styles":[{"key","label","suits"}],"voices":[{"key","label","description"}],
                  "music":[{"key","title","artist","mood","bpm"}],
                  "hook_techniques":[{"id","name","about"}],
                  "structures":[{"id","name","about"}]},
      "past_videos": [{"title","idea","hook","genre","style","voice","music","account","views_24h","source"}]}
POST /api/routines/{id}/plan
  {"slots": [{"slot_id","title","idea","genre","hook","hook_technique","structure","style","voice_key","music_key","notes"}]}
  -> 200 {"status":"planned","slots":20}
  -> 422 {"error":"plan_issues","issues":[{"slot_id","message"}]}   nothing saved; fix and post all again
POST /api/routines/{id}/fail  {"message"} -> 204                       the routine goes back to draft
```

- One brief per slot, every slot. `style`, `voice_key` and `music_key` must come from `allowed`;
  `genre` from `genre_mix` when it has one (meet `genre_targets`, and spread genres out).
- **Never repeat an idea** from `past_videos` (made, or planned by another routine) or from
  another slot: the same title, or most words in common, is refused. `views_24h` shows what did
  well; lean on what worked without copying it.
- Follow `rules` (they often ask for an experiment, e.g. rotating voices or hook styles) and say in
  `notes` which experiment a slot belongs to. `idea` is what the video shows (20+ characters);
  `hook` is its first line, **12 words or fewer** (`HOOK_WORDS_MAX` in
  `src/lib/domain/factory/hook-types.ts`, the same number as video-script's hook rules; BC-61).
- `hook_technique` (required) comes from `allowed.hook_techniques`: video-editor's explainer set
  (`video-script/references/hook-types.json`), or the creator formulas when the routine uses an
  avatar. Techniques rotate: the same one never runs twice in a row on one account, and none takes
  more than a third of a plan of four or more slots. Write the hook in its technique, from checked facts.
- `structure` (required) comes from `allowed.structures`: video-editor's script structures
  (`video-script/references/structures.json`, Playbook ch 5). They rotate the same way (never twice in
  a row on one account, none on more than a third of a plan of four or more slots). The video's script
  checkpoint sends the same id as `structure`.

### A routine's video (`STEP=all`)
Each slot's video starts `lead_minutes` before it posts, as a production with every step on
autopilot, fired once with `STEP=all`. The session runs `idea → script → style → visuals →
(face_quote) → render` itself: post each step's checkpoint as usual; the response says
`{"status":"approved","next_step":"script"}`, so go straight on with `next_step` (no new session
comes). If a step answers `"waiting"`, stop: the routine reports what it waits for.

The brief's `routine` block has the routine's `rules`, `references`, the slot's `brief` (title,
idea, genre, hook, style, voice, music) and `post_at`; `video.genre` and `video.tags` are set.
`hero_assets` is false: don't propose hero 3D assets. With no one watching, the **render**
checkpoint carries four more fields:

| Field | |
|---|---|
| `review` | `{"passed": true|false, "notes": ["…"]}`: your own check of the render (watch the contact sheet: text cut off, wrong order, silence, a frame that breaks the style). `false` redoes the render once with your notes as `NOTE`. |
| `cover`, `cover_t_s` | a 1080×1920 JPEG of the best frame, uploaded through `/assets` (`image/jpeg`), and its time. Without one the video still posts, with Instagram's own frame. |
| `caption`, `hashtags` | the caption (≤ 2200 with hashtags; credit lines are added if missing) and **2–5 descriptive hashtags**: Ready to post refuses more than 5 on Instagram (BC-57), counting the caption's own. |
| `qa`, `visual_score`, `stills`, `contact_sheet`, `revisions` | the version report (above). |

**Skip rule (BC-54, playbook Ch 2).** When the render carries any `qa` record with
`status: "fail"` **and** `review.passed` is `false`, the slot is **skipped**: the measured checks
still fail after your fix passes, so Broadcast neither redoes it nor posts it, and the slot's
message names the failing check ids. The video stays in the Content Factory with its reports. Any
other failed `review` keeps the single redo with your notes as `NOTE`.

Broadcast then saves the pack, runs the ready-to-post checks (below) and, depending on the routine's
approval, schedules the video at its slot or leaves it for Matthew. Still never queue it yourself.

### Insights in the planner brief (ADR 0012)
The brief also has `insights`: what the numbers say so far.

```
"insights": {
  "readings": [{"post_id","title","account","age","hook_technique","structure","style","routine",
                "observed":["…"],"hypotheses":["…"],"created_at"}],          latest 20, newest first
  "stats": {"by_technique": [{"key","count","median_watch_pct","median_skip_rate","median_sends_per_reach"}],
            "by_structure": […], "by_style": […], "by_routine": […]}         medians of the 7-day snapshots
}
```

`key` is the technique or structure id, the style key or the routine's name; `count` the videos
behind the medians (a rate is `null` when no video had the numbers for it). Prefer what the stats
favour, but keep rotating techniques and structures; change a house rule only on repeated evidence
(several videos, more than one reading).

## Insights readings (ADR 0012)
Broadcast freezes each posted video's numbers at **24 h, 72 h, 7 d and 28 d** (`post_snapshots`,
captured by the hourly video sync) and, once a day when snapshots wait for a reading, fires one
session through the same routines trigger:

```
Broadcast insights readings. Follow .claude/skills/broadcast-factory/SKILL.md (Insights readings).
BROADCAST_URL=https://broadcast-iota-murex.vercel.app
BROADCAST_TOKEN=bcf_live_…          insights-scoped (24 h); a video's or a routine's token is refused
STEP=insights
```

```
GET  /api/insights/due
  -> {"rates": {"watch_pct": "Watch % (avg watch ÷ length)", …},
      "due": [{"post_id","age","captured_at","published_at",
               "post": {"account","caption","permalink"},
               "video": {"id","title","hook","script":["…"],"hook_technique","structure","style",
                         "routine","length_s","recipe"},
               "counts": {"views","reach","likes","comments","shares","saves","avg_watch_s","skip_rate","follows"},
               "rates": {"watch_pct","skip_rate","sends_per_reach","likes_per_reach","follows_per_1k_views","views_per_viewer"},
               "account_medians": {"videos", …the same rates…}}]}      the account's medians at the same age
POST /api/insights/readings
  {"post_id","age":"24h"|"72h"|"7d"|"28d","observed":["…"],"hypotheses":["…"]}
  -> 200 {"status":"saved"}                                 replaces an earlier reading of that snapshot
  -> 422 {"error":"bad_reading"|"causal_claim","message"}   nothing saved
  -> 404 {"error":"unknown_snapshot"}                        no such snapshot in this workspace
```

- One reading per due snapshot: `observed` (at least one line) says what the numbers show against
  the account's same-age medians; `hypotheses` what might explain it. At most 6 lines each, 300
  characters a line.
- **No causal claims**: a line with "caused", "drove", "because of" or "made it go viral" (and
  close forms) is refused. One video can't show a cause.
- Rates are computed from raw counts, never stored; a rate is `null` ("n/a" on the page) when a
  number is missing or a denominator is zero. Instagram's sync stores views, reach, likes,
  comments, shares and saves; watch time, skip rate and follows aren't fetched yet, so watch %,
  skip rate and follows per 1,000 views are `null` for live posts until the provider reports them.
- In the Sandbox no session runs: a fake runner writes canned, non-causal readings at once
  (Insights → "Write readings now", or the tick).

## Brand set-up (ADR 0011)
A brand is set up in seven steps, in order: `name` (names + promise), `palette`, `type`, `logo`,
`voice`, `rules` (treatments, signature, never-list) and `profiles` (copy per platform). Matthew
writes the brand idea and presses **Start set-up** on the brand page; each step fires one session
through the same routines trigger:

```
Broadcast brand set-up step. Follow .claude/skills/broadcast-factory/SKILL.md (Brand set-up).
BROADCAST_URL=https://broadcast-iota-murex.vercel.app
BROADCAST_TOKEN=bcf_live_…          brand-scoped (24 h); every other API refuses it, and this one refuses theirs
BROADCAST_BRAND_ID=<uuid>
STEP=palette
NOTE=warmer colours, please          only on a redo
```

```
GET  /api/brands/{id}/setup/brief
  -> {"brand": {"id","name","idea","promise","kit","kit_version","voice_key"},
      "step": {"step","attempt","note","ask"},            the step this session runs (null if none)
      "steps": [{"step","status","attempt","picked","note"}],   every pick so far
      "options": {"count": {"min":2,"max":5}, "shape": {"palette": "…", …}},
      "libraries": {"color_roles","contrast","typefaces","treatments","limits","voices",
                    "style_packs","platforms"}}
POST /api/brands/{id}/setup/uploads   {"files": ["logo-1.svg", "palette-1.png"]}
  -> 201 {"uploads": [{"name","path":"brands/{id}/setup/logo-1.svg","upload_url"}]}
                                       PUT the bytes to upload_url (svg or png, ≤ 10 MB)
POST /api/brands/{id}/setup/options   {"step": "palette", "options": [ …2–5 options… ]}
  -> 201 {"ok": true}                  Matthew sees them on the brand page
  -> 422 {"error":"invalid_options","issues":[{"field":"options.1.palette.signal","message"}]}
                                       every issue at once; nothing saved
  -> 409 {"error":"not_running"}       the step isn't running (picked, redone or another step)
POST /api/brands/{id}/setup/fail      {"step", "message"}   -> 204; the page offers a redo
```

Option shapes (each may add `"why"` (≤ 400 characters) and a `"preview"` image path from
`/uploads`):

| Step | Option |
|---|---|
| `name` | `{"name", "promise"}`: name ≤ 60, promise ≤ 200 characters |
| `palette` | `{"palette": {ink, paper, muted, signal, second, problem}}`: hex; paper, muted and signal ≥ 4.5:1 on ink, second and problem ≥ 3:1; one colour per role |
| `type` | `{"typefaces": {"headline", "body"}}` from the brief's open-licence `typefaces` |
| `logo` | `{"logo": "brands/{id}/setup/….svg"}`: uploaded first, readable at 110 px |
| `voice` | `{"voice_key"}` from the brief's `voices` |
| `rules` | `{"treatments": {titles, backgrounds, icons, graphs, animation, transitions, audio}, "signature", "never": […]}` |
| `profiles` | `{"profiles": {"instagram"\|"tiktok"\|"youtube": {"handles": […], "name", "bio", "link"?, "first_posts"?}}}` within each platform's limits (`libraries.platforms`) |

- Matthew picks one option (written into the brand at once: name and promise, the kit, the
  voiceover or the chosen logo) and the next step fires, or writes a note and redoes the step
  (`attempt` + 1, `NOTE=`). Every part stays editable by hand on the brand page.
- Nothing is created or changed on Instagram, TikTok or YouTube: the profile copy is for Matthew to
  set up the accounts himself.
- In the Sandbox no session runs: a fake runner posts canned options at once (`/dev` →
  `brand-setup-start`, `brand-setup-palette`).

## Ready-to-post checks (BC-39, BC-57, BC-61)
Mark ready (and Schedule, and a routine's finish) runs every check below; each passes or fails,
and **any failure blocks** the version (there is no warning level). The Ready to post tab shows the
same list.

| Check | Fails when |
|---|---|
| 9:16, file size, length | not 9:16, over 50 MB, outside 3–90 s |
| Caption length | caption plus hashtags over 2200 characters |
| Credits in the caption | a credit line (music, voice, avatar, imagery) is missing |
| Licences for a commercial account | the account is tagged **Commercial** (any case) and a credit line is NonCommercial (`NC` as in CC BY-NC / BY-NC-SA, or "NonCommercial") |
| Hashtags | more than 5 on Instagram (30 elsewhere), pack and caption counted together |
| Hashtags add new words | a hashtag (pack or caption) is a word of the caption; the caption's credit lines and its own hashtags don't count as caption words |
| AI label | an avatar video's post isn't flagged as AI-generated |
| AI disclosure on the account | an avatar video's account hasn't ticked Instagram's AI-generated profile label **and** the "AI creator" bio line (Accounts page, under the account's status; also in the avatar studio) |
| Loudness, true peak | outside −16…−12 LUFS, above −1 dBTP (when the render reported them) |
| Cover | only once a cover is being picked: none chosen |

The account checks (disclosure, NC licences) aren't fixed by a new render, so a routine fails the
slot with the reason instead of redoing the render (`account_not_ready`). Separately, **one render
goes to one persona**: queueing a render (Schedule, a routine, Add content or `POST /api/content`)
on an avatar account is refused (`persona`) when the same render already has a post, or is being
added, on another avatar account; removed posts don't count and accounts without an avatar are
never limited.

## Sandbox
In the Sandbox workspace no session runs: a fake runner posts canned outputs (and a canned intent)
for every step, answers a sent batch at once with a new version and a canned reply per note, and
the proxy's fake provider "generates" clips at once at the quoted price, so the whole page can be
tested on production with no money (`/dev` → `factory-*` scenarios).
