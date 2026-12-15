# Design system: Broadcast

Source of truth for every UI ticket. It started from the approved vision mockup
(`docs/vision-mockup.html`, v3) and the workflow's `ui-design` skill; the December 2026 revamp
moved it to a teal-and-cream look (cream paper, deep-teal ink and blocks, one olive-gold
highlight, lilac for soft actions, Inter Tight, pill buttons). When the mockup and this file
disagree, this file wins. If a ticket needs something this file doesn't cover, extend this file
in the same PR.

## Direction
- **Mode:** Operate. Broadcast is a working tool used at a desk in daylight. Its category sets
  the layout (side navigation, tables, drawers, standard controls). The brand adds type,
  palette, density and one signature move.
- **Signature move:** the Workflow canvas reads like a **departures board**. Accounts sit on a
  shaded band along the "now" line, each with a countdown to its next post printed on the line.
  Upcoming posts stack above (the next one nearest the line) and posted ones below (newest
  first), with arrows showing the order.
- **Light first, with a real dark theme.** Colour shows state. It is never decoration.

## Tokens
Defined once in `src/styles/tokens.css` on `:root`. The dark values apply under
`@media (prefers-color-scheme: dark)` (guarded with `:root:not([data-theme="light"])`) and under
`:root[data-theme="dark"]`. Components only ever use tokens, never literal colours.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f5f4ee` | `#0b1a1c` | page ground (cream paper) |
| `--canvas` | `#efeee6` | `#0e2023` | Workflow canvas ground |
| `--dot` | `#dcdacd` | `#1f3438` | canvas dot grid |
| `--surface` | `#ffffff` | `#11262a` | cards, tables, drawers, modals |
| `--surface-2` | `#faf9f5` | `#152d31` | table header, secondary panels |
| `--hover` | `#f0efe7` | `#1a3539` | hover fills, tag background |
| `--line` | `#e2e0d6` | `#223c40` | hairlines |
| `--line-2` | `#cdcabd` | `#2f4c51` | stronger borders, inputs |
| `--ink` | `#10292d` | `#eef2ec` | primary text |
| `--ink-2` | `#3f5457` | `#b6c5c1` | secondary text |
| `--ink-3` | `#66726f` | `#8ea19d` | tertiary text, labels |
| `--accent` | `#0f3238` | `#d9ebe5` | primary buttons, selection, focus |
| `--accent-hover` | `#1b4a52` | `#eef7f3` |  |
| `--accent-soft` | `#e3ebe8` | `#1d3a3e` | selection, focus halo, chart fill |
| `--accent-ink` | `#1d5560` | `#a6d6ca` | accent text on light grounds, links |
| `--on-accent` | `#ffffff` | `#0c2f35` | text on accent |
| `--gold` | `#8c7b33` | `#d2bf6e` | highlight words, section labels, the best day |
| `--gold-soft` | `#f3eedb` | `#2e2a17` | gold highlight fill |
| `--lilac` | `#dcd8f8` | `#2d2a52` | soft secondary buttons |
| `--lilac-ink` | `#1e1a44` | `#e3e0ff` | text on lilac |
| `--rail` | `#eeede5` | `#0e2124` | navigation sidebar |
| `--rail-2` | `#ffffff` | `#183236` | active sidebar item |
| `--rail-ink` | `#4d5f5f` | `#a9bab6` | sidebar text |
| `--rail-ink-hi` | `#10292d` | `#ffffff` | active sidebar text |
| `--rail-line` | `#e0ded3` | `#1d3639` | sidebar borders |
| `--rail-good` | `#2f7d57` | `#6cc79a` | state colours in the sidebar |
| `--rail-warn` | `#9a5b12` | `#e3b35e` |  |
| `--band` | `#e9e7dc` | `#132a2d` | the account band on the canvas |
| `--band-line` | `#d6d3c5` | `#25403f` |  |
| `--hdr` | `#0c2f35` | `#1b4047` | account header cards (deep teal) |
| `--hdr-ink` | `#ffffff` | `#ffffff` |  |
| `--hdr-ink-2` | `#a9c0bc` | `#b8cdc9` |  |
| `--hdr-line` | `#24474d` | `#2c555c` |  |
| `--hdr-good` | `#9fe0bd` | `#9fe0bd` | up on a deep-teal card (Tracking) |
| `--hdr-warn` | `#e8c766` | `#e8c766` | needs-attention marker on a header |
| `--hdr-hover` | `rgba(255, 255, 255, 0.12)` | `rgba(255, 255, 255, 0.12)` | hover fill of the icon link on a header |
| `--hdr-shadow` | `0 6px 18px -8px rgba(12, 47, 53, 0.55)` | `0 6px 18px -8px rgba(0, 0, 0, 0.6)` | resting header card |
| `--hdr-shadow-hover` | `0 10px 24px -10px rgba(12, 47, 53, 0.6)` | `0 10px 24px -10px rgba(0, 0, 0, 0.7)` | hovered header card |
| `--good` | `#2f7d57` | `#6cc79a` | ready, live, up |
| `--good-soft` | `#e6f2eb` | `#15301f` |  |
| `--warn` | `#9a5b12` | `#e3b35e` | needs attention, paused |
| `--warn-soft` | `#fbf1df` | `#30240f` |  |
| `--warn-line` | `#ecd29f` | `#5c4519` |  |
| `--bad` | `#b4382b` | `#ef8577` | failed, destructive, down |
| `--bad-soft` | `#fbecea` | `#371b18` |  |
| `--bad-line` | `#efc0b9` | `#62302a` |  |
| `--now` | `#10292d` | `#eef2ec` | the now-line, its tag, toasts, chart tooltips |
| `--on-now` | `#ffffff` | `#0b1a1c` |  |
| `--chart-1` | `#008f86` | `#1aa89c` | first chart series (teal); single-series charts |
| `--chart-2` | `#9a7d1e` | `#b8901f` | second series (olive gold) |
| `--chart-3` | `#7b6fe0` | `#8a80ee` | third series (lilac); more accounts fold into Other |
| `--shadow` | `0 1px 2px rgba(16, 41, 45, 0.06), 0 1px 3px rgba(16, 41, 45, 0.04)` | `0 1px 2px rgba(0, 0, 0, 0.4)` | resting surfaces |
| `--shadow-lg` | `0 24px 48px -20px rgba(16, 41, 45, 0.3), 0 2px 6px rgba(16, 41, 45, 0.06)` | `0 24px 48px -20px rgba(0, 0, 0, 0.7)` | hover, popovers, drawers, HUD |
| `--scrim` | `rgba(16, 41, 45, 0.32)` | `rgba(0, 0, 0, 0.5)` | modal and drawer backdrop |

Avatar colours (white initials, the same in both themes): `#2f6f8f`, `#3a5bb8`, `#6a5a9a`,
`#a3562d`, `#2c7a55`, `#5b6577`. Each account gets one, picked from its id.

Also in `tokens.css` (not colours of their own, or taken from the mockup): `--scrim` (modal and
drawer backdrop, `rgba(20,25,34,.32)` light / `rgba(0,0,0,.5)` dark), the avatar colours as
`--avatar-1` … `--avatar-6` with `--on-avatar`, radii `--r-xs` 6px / `--r-s` 8px / `--r` 12px /
`--r-lg` 16px / `--r-pill`, `--font-sans` (Inter Tight from `next/font`, then system fonts),
`--rail-w` 232px and `--gutter` 28px. Chart series: `--chart-1` (teal), `--chart-2` (gold, the
highlighted mark), `--chart-3` (lilac), validated for colour-blind separation in both themes. A unit test (`src/styles/tokens.test.ts`) checks that `tokens.css`
matches the table above, that body text keeps ≥ 4.5:1 contrast in both themes, and that no file
in `src/` other than `tokens.css` holds a literal colour.

## Type
- **Inter Tight** (Google Fonts, `next/font`), weights 400 / 500 (600 only for tiny labels).
  Headings at 500 with −0.02em tracking; big numbers at 400 with tighter tracking.
  `font-variant-numeric: tabular-nums` on `body`.
- Scale: 12 (meta, small labels), 12.5 (help, secondary), 13 (table cells, card titles), 14 (body,
  buttons), 15 (section headings in drawers, lane titles), 17 (modal and card titles), 26 (page
  titles), 24 (big numbers in drawers), up to 76 (the Tracking hero number).
- Sentence case everywhere. No all-caps, no letter-spaced eyebrows, no monospace (except code
  paths in the Content Factory).

## Shape, space, depth
- Radius: 12px for cards, tables, drawers and popovers; pills for buttons, selects, search
  fields and segmented controls; 8px for inputs and textareas; 6px for tags and small chips;
  16px for modals and the deep-teal blocks; 50% for avatars and status dots.
- Spacing steps: 4, 6, 8, 10, 12, 14, 16, 20, 24. Page gutter 28px (16px on phones). Use flex or
  grid `gap`, not margins.
- Borders are 1px hairlines. Shadows always have an offset and a blur. No glows or coloured
  halos (the only halo is the 3px `--accent-soft` focus and selection ring).

## Layout
- **Shell:** a 232px light sidebar on the left in the page's cream (teal logo, Workflow,
  Tracking, Insights, Accounts, Content Factory, Posts, Routines, Styles, Voices, the workspace switch as a pill, and the
  scheduler status in its footer). The active item is raised: white, a soft shadow and a hairline
  ring. Each tab opens with a header on the page background: a 26px title, an inline stats line (items split by 1px dividers, e.g. "13 scheduled | Next post in
  9 h 46 min | 9 posted today | 1 failed"), then actions on the right. Below 760px the rail
  becomes a bottom tab bar.
- **Performance line (Workflow):** a slim 38px line under the top bar, not KPI tiles. A small
  period select (Last 7 days by default, Last 30 days, All time), then views, reach, likes,
  comments, shares, saves and followers as "**12.4K** views" items split by 1px `--line`
  hairlines, tabular numbers, `--ink-2` labels with `--ink` values. The change against the period
  before follows as a plain "+12%" / "−4%" in `--good` / `--bad` (none for All time). A number no
  post reported shows "—". Totals follow the Tag filter. Scrolls sideways on phones.
- **Workflow canvas:**
  - Infinite pan and zoom with transform scale between 0.28 and 1.8. Drag to pan, wheel to
    scroll, ctrl/cmd + wheel or pinch to zoom.
  - The zoom HUD sits bottom-left (−, %, +, Fit all, Back to now) and the minimap bottom-right
    (190×116).
  - Geometry: columns 372px apart; cards 256px wide; account header 104px tall; post cards 104px
    tall; 40px vertical gaps holding the arrows.
  - The account band is `--band`, extending 14px above and below the headers, with a 1.5px
    `--now` line through it. The "Now: Thu 5 Nov, 22:14" tag sits at the left. Each column's
    "Next in 10h 46m" chip is centred in the gap to its right.
  - Lane labels ("Upcoming", "Posted") with one line of help sit to the left of the first column.
  - Below 60% zoom, small text hides and times and handles grow (semantic zoom).
  - Columns follow the order accounts were added. Upcoming shows up to 4 rows (posts by time,
    then dashed open slots from the planner), then "N more in backlog"; Posted shows the last 7
    days, newest first, then a dashed tail. Failed cards give a one-line reason ("Wrong aspect
    ratio. Open to fix."); the full error lives in the post drawer. The chip reads "Next in
    10h 46m", "Paused" (account needs attention or its queue is paused) or "Nothing queued".
  - The Tag select filters columns and then fits the remaining ones in view.
- **Tracking:** views first. Filters in one row (period 7/28/90/365 days, platform, account or
  brand, routine), all in the URL. With a routine chosen, a white card above the hero says what
  it's about (name, status, a sentence or two, then dates, cadence, accounts, genre mix, approval
  and tags in grey, and Open routine). A deep-teal block leads with today's views as the one big number, how
  it compares with the average day, and yesterday; beside it average a day, best day, the last 7
  days and the above-average streak. Then the daily chart (columns, the best day in gold and
  labelled, today lighter, the average as a hairline; a metric switch that includes posts
  published a day; the tooltip also says how many posts went out that day), a hairline-topped
  totals row (views, posts with their average a day, views a video (average lifetime views of the videos posted in the period, with the median), engagement, then likes, comments, shares and saves), by account and by weekday, a Claude tokens card (tokens used by the Factory videos posted in the period, the
  average a video, output, input, cache reads, views per 1K tokens), and the videos table as a
  440px scrolling window with search and sort (newest first by default; a Tokens column links to the Factory video). Opening the page fetches fresh numbers when the last sync is over 15 minutes old.
- **Accounts:** a table in one bordered surface, grouped by brand (group rows). Columns: Account
  (avatar, handle linked to the profile, platform), Status (dot + word + reason), Tags (inline
  add/remove), Description (inline textarea, autosaves), Followers, Slots a day, Backlog,
  Details. Toolbar: search, Tag select, Status select.
- **Voices (BC-64):** the voice library, laid out like Styles. The header's stats line counts
  voices, those in use and candidates. Two segmented controls: Show (All, In use, Designed, Your
  clone, Stock, Candidates) and Takes (Directed, Today's method). A grid of cards: the name above
  a white card whose top is an `--hdr` stage holding "Tone: “line”", a round play button and the
  take's real waveform; tone pills under it change the line without opening the card; then
  Voice, Pace (average wpm), Engine and Used in. Clicking a name or card opens its panel under
  the card's row, across the grid (`?voice=` in the URL, Escape closes). The panel has two tabs.
  Tones and direction: a deep-teal player (tone pills, the line with its stressed words marked
  in gold, the direction, play and waveform, a take switch, then pace against the tone's aim,
  pitch range and words heard) beside the whole read and the reference clip; five tone cards
  (direction, Chatterbox settings, target pace, pauses, roles, measured pace in `--good` or
  `--warn`); the sample script as a table line by line (tone, direction, what was applied, the
  directed take and today's take with their measurements). How it's made: source, engine,
  design prompt, suits and avoid, the videos that used it, how a take is made and the rights.
  One player plays at a time.
- **Drawers** slide in from the right (440px max). **Modals** are 720px max; the wizard has a
  vertical stepper on the left.

## Components
- **Buttons:** primary (accent fill), secondary (surface + `--line-2` border), ghost, danger
  (red text), soft (lilac fill). Pills, 36px tall. Verb-first labels ("Add to queue", "Reconnect Instagram").
- **Status:** a 7px dot in the state colour plus a word ("Ready", "Needs attention", "Not
  connected", "Live"). No pills.
- **Tags:** 22px, 4px radius, `--hover` background; the × appears on hover and focus.
- **Post card:**
  - A 9:16 thumbnail (50×88) with a 3px top strip in the account colour, a play mark and the
    duration. The real thumbnail replaces the placeholder once uploaded.
  - Then the time ("Tomorrow, 13:00") with a status word on the right (Scheduled, Pinned,
    Paused, Failed), the 2-line title, and a footer (queue slot / fixed time / metrics with
    icons).
  - Open slots are dashed, empty cards. Failed cards have a `--bad-soft` fill and a `--bad-line`
    border.
- **Account header:** an `--hdr` deep-teal card with a 42px avatar (platform badge), the handle, "Brand,
  Instagram", an open-profile icon link (new tab), and a hairline-divided footer (followers,
  backlog). Needs attention: a 3px `--hdr-warn` inset top edge and an amber footer message.
- **Icons:** one stroke set, 1.6px stroke, 16px (Lucide in code). Platform glyphs for Instagram
  and TikTok.
- **Charts:** inline SVG coloured from tokens. Stats bars: `--accent-soft` with an `--accent`
  outline, the latest bar solid `--accent`, missing refreshes dashed. Followers: an area line
  with an emphasised endpoint.
- **Toasts:** bottom centre, `--now` background, a check icon, and words that echo the action
  ("Added to 2 queues. First post Tomorrow, 13:00.").

## Copy
- The user's words: "account", "queue", "slot", "backlog", "post", "Needs attention".
- Times as "Today, 19:00", "Tomorrow, 09:00", "Sat 7 Nov, 12:00"; relative as "in 9 h 46 min" or
  "3 h ago".
- Errors say what went wrong and how to fix it ("Instagram rejected the video because it is
  1080 × 1350. Reels must be 9:16 (1080 × 1920).").

## Avoid (from `ui-design`)
Dark background with one glowing accent, purple or indigo, gradient text, monospace or all-caps
labels, eyebrows, rows of boxed KPI tiles, " · " meta strings, "→" on links, pill-shaped
status badges, fake
gradient artwork, and fade-in animations on every element. Motion only answers actions:
drawers sliding in, a toast, the fresh-card highlight after adding content.
