# Content API

(Setting up a posting routine with the same key: see [Routines](#routines-adr-0014).)

How a video-editor session (or any agent) queues a finished render on Broadcast. The API **only
queues**: the scheduler publishes each post at its time, exactly as for videos added on the
dashboard. Decision record: `docs/decisions/0005-uploads-and-content-api.md`.

## Quick start

1. On the dashboard, open **/dev/api-keys**, name a key (e.g. `video-editor`), pick the
   workspace and create it. Copy the key: it is shown once. Only a hash is stored.
2. Set two environment variables where the session runs:
   - `BROADCAST_URL`: the dashboard's address, e.g. `https://broadcast.example.com`
   - `BROADCAST_API_KEY`: the key (`bc_live_…` or `bc_sandbox_…`)
3. Run the script from this repository (Node 22, no dependencies):

```sh
node scripts/broadcast-upload.mjs --file render.mp4 --caption "Day 42: …" \
  --accounts codingjourney,trip.app
```

It prints where each post landed:

```
Added to 2 queues. First post Tomorrow, 09:00.
  @codingjourney  2026-11-06T09:00:00.000Z
  @trip.app  2026-11-06T12:00:00.000Z
```

Options:

| Option | Meaning |
|---|---|
| `--file <path>` | The video (MP4 or MOV). Required, or `--images`. |
| `--images <a.jpg,b.jpg>` | An image carousel instead: 2 to 20 JPEGs, in posting order. |
| `--alt "<text>"` | A description of an image; repeat it in the images' order. |
| `--accounts <a,b>` | Handles (with or without `@`) or account ids, comma-separated. Required. |
| `--caption "<text>"` / `--caption-file <path>` | The caption (up to 2,200 characters). |
| `--pin <time>` | Pin to a time instead of the next open slot: `2026-11-08T12:00` is read in the workspace's timezone; `2026-11-08T12:00:00Z` is absolute. |
| `--json` | Print the API's JSON response (`{ ok, media_id, message, posts }` or `{ ok: false, step, status, error, message }`). |

Exit code 0 means queued, 1 refused or failed (the message says why), 2 wrong usage.

## The video

The same rules as the dashboard's Add content: MP4 or MOV, H.264 or HEVC, **9:16** (1080 × 1920
is best, at most 1920 pixels wide), **3 to 90 seconds**, **up to 50 MB**. The server reads the
uploaded file itself (no trust in what the client says) and refuses anything else with the same
messages the dashboard shows. A refused file is deleted; upload a fixed render again.

## An image carousel (ADR 0014)

2 to 20 **JPEG** images of the **same shape** (between 4:5 and 1.91:1; 1080 × 1350 is best), each
320 to 1440 pixels wide and up to 8 MB. It posts to Instagram as one swipeable post.

```sh
node scripts/broadcast-upload.mjs --images 1.jpg,2.jpg,3.jpg --alt "A chart" \
  --caption "Swipe for the answer" --accounts codingjourney
```

Over HTTP: step 1 takes `{ "slides": [{ "bytes": 123456 }, …] }` and answers with `upload_urls`, one
per image in order; `PUT` each with `Content-Type: image/jpeg`; step 3 is the same, with an optional
`"alt_texts": ["…", ""]`. A bad set of images is `422 invalid_slides`.

## Keys

- A key belongs to one workspace and can only queue to that workspace's accounts. A Sandbox key
  naming a Live account gets `403 wrong_workspace` (and the other way round).
- Revoking a key on /dev/api-keys stops it on its next request.
- Sandbox keys are deleted whenever a scenario loads (the Sandbox is reset). Make a new one after.
- Each key may ask for 30 uploads per hour.

- In a Claude cloud environment, save the key as a network secret for the dashboard's host in the
  `X-Api-Key` header, without a prefix. In `Authorization` it would replace the Content Factory
  sessions' own tokens.

## HTTP, step by step

All requests: `Authorization: Bearer <key>` (or `X-Api-Key: <key>`), JSON bodies up to 16 KB. Errors are
`{ "error": "<code>", "message": "<what to do>" }`.

**1. `POST /api/content/uploads`** with `{ "file_name": "render.mp4", "bytes": 12345678,
"content_type": "video/mp4" }` (`content_type` optional) →
`201 { upload_id, upload_url, method: "PUT", content_type, expires_at }`.

**2. `PUT <upload_url>`** with the file as the body and `Content-Type: <content_type>`. The
file goes straight to storage, never through the app. The URL works for two hours.

**3. `POST /api/content`** with

```json
{
  "upload_id": "…",
  "caption": "Day 42: …",
  "accounts": ["codingjourney", "@trip.app"],
  "timing": "next_slot"
}
```

(`timing` may also be `{ "pinned_at": "2026-11-08T12:00" }`) →
`201 { media_id, message, posts: [{ id, account_id, handle, status, scheduled_at }] }`.
`scheduled_at` is UTC; it is null when the account has no posting times yet. `status` is
`queued`, or `paused` when the account needs attention (it posts once reconnected).

| Status | `error` | Meaning |
|---|---|---|
| 400 | `invalid_request` | The body isn't what the endpoint expects (the message says which field). |
| 401 | `unauthorized` | No key, an unknown key or a revoked key. |
| 403 | `wrong_workspace` | An account is in the other workspace. |
| 404 | `upload_not_found` | No such upload in this key's workspace. |
| 409 | `upload_missing` | The file hasn't arrived yet: finish the PUT, then send step 3 again. |
| 409 | `upload_used` | This upload was already queued. Each upload is queued once. |
| 410 | `upload_expired` | The upload is over two hours old. Start again. |
| 413 | `too_large` | The JSON body is over 16 KB. |
| 422 | `invalid_file` / `invalid_video` | The file breaks a Reels rule (message as on the dashboard). |
| 422 | `unknown_account`, `caption_too_long`, `pinned_past`, `pinned_invalid` | Fix and send step 3 again with the same upload. |
| 422 | `persona` | One render goes to one avatar account (BC-61): the accounts include two with an AI avatar. Send it to one of them (plus any accounts without an avatar); make a separate video per persona. |
| 429 | `rate_limited` | Too many uploads this hour; see `Retry-After`. |

## Routines (ADR 0014)

A Claude session can set up a posting routine with the same key. The skill
`.claude/skills/set-routine` says how to turn a request into a command:

```sh
node scripts/broadcast-routine.mjs options
node scripts/broadcast-routine.mjs create --accounts codingjourney --per-day 5 --days 5 \
  --posts "3d,2d,3d,any,carousel" --dry-run
```

**`GET /api/routines`** → `{ workspace, now, timezone, accounts, formats, styles: [{ key, label, look
}], voices, music, genres, templates, routines }`.

**`POST /api/routines`** makes the routine and starts planning it. Nothing is made or posted until
Matthew approves the plan on its page.

| Field | Meaning |
|---|---|
| `accounts` | Handles or ids. Required. |
| `posts_per_day` | Per account. Required. |
| `days` or `ends_at` | How long it runs: whole days from the start, or a time. One is required. |
| `starts_at` | Default now. Times like `2026-11-08T12:00` are in the workspace's timezone. |
| `window_start`, `window_end` | Default `09:00` to `21:00`. |
| `lead_minutes` | How long before its post a video is started. Default 180. |
| `max_parallel` | How many are made at once. Default 3. |
| `approval` | `auto` (default: posts when ready, once the plan is approved) or `review`. |
| `posts` | One rule per post of the day, in order: `{ "format": "video" \| "carousel", "look": "2d" \| "3d" \| "any", "styles": [], "genre": "", "note": "" }`, every field optional. A shorter list repeats. |
| `styles`, `voices`, `music`, `genre_mix`, `references`, `rules` | As on the form; keys from `GET`. `"voices": ["none"]` makes videos with music and no voiceover (`--music-only`; ADR 0015). |
| `template` | A saved template's name; what you send replaces its fields. |
| `name`, `tags` | Optional. |
| `dry_run` | `true`: answer with the schedule and save nothing. |

→ `201 { id, url, planning, message, name, timezone, approval, posts, schedule: [{ post_at, local,
account, post_of_day, what, making_starts, short_notice }] }`, or `200` with `dry_run`. A request
with mistakes is `422 invalid` and the message lists all of them. Every `POST` makes a new routine.
