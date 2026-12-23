---
name: set-routine
description: >-
  Set up a posting routine on Broadcast for one or more accounts when Matthew asks in words, for example "take
  this account and post 5 times a day for the next 5 days", "make the second post of the day 2D" or "add an image
  carousel every day". Use for creating a routine or a posting schedule from a Claude session. It creates and
  plans the routine through Broadcast's API; Matthew approves the plan on the dashboard. Not for posting or
  queueing a finished video (docs/content-api.md) or for a Content Factory step.
---

# Set a routine

Run the script from the root of the broadcast repository (add the repository to the session if it isn't there), with
`export NODE_USE_ENV_PROXY=1` in a cloud session.

1. **Check access:** `node scripts/broadcast-routine.mjs options`. On a 401 the session has no key. Matthew makes one on
   Broadcast's `/dev/api-keys` (workspace Live) and saves it as a network secret for the dashboard's host, in the
   header **`X-Api-Key` with no prefix**. Never in `Authorization`: that would replace the Content Factory sessions'
   tokens and break them. Ask with the credential form if there is one, never in chat. Never print or commit a key.
2. **Read what it lists:** accounts, styles (with 2D or 3D), voices,
   music, genres, templates and the routines so far. Match the account Matthew named to a handle. If two fit, or
   none does, ask. If the account already has a routine over the same days, say so before adding another.
3. **Turn the request into a command** and run it with `--dry-run` first:

   ```bash
   node scripts/broadcast-routine.mjs create --accounts codingjourney --per-day 5 --days 5 \
     --posts "3d,2d,3d,any,carousel" --dry-run
   ```

   - "for the next 5 days" is `--days 5`, from now. A named start is `--from`, a named end is `--until`; both are
     in the workspace's timezone.
   - `--posts` has one rule per post of the day, in order. "The second one is 2D" with nothing said about the rest
     is `any,2d,any,any,any`. Leave it out when no rule was given.
   - Defaults: posts between 09:00 and 21:00, each video started 3 hours before it posts, and finished videos post
     by themselves once the plan is approved. Add `--wait-for-approval` if he wants to see each one first.
   - "No voiceover", "just music" is `--music-only`. Carousels are always silent.
   - Topics, tone and tests go in `--rules`, in his words.
4. **Check the schedule it prints** against what was asked: the number of posts, the days, the rule on each. Then run
   the same command without `--dry-run`. He asked for the routine, so there is no need to ask again unless the dry
   run shows something he didn't expect, such as short-notice posts.
5. **Tell him** the number of posts, the first and last time, the rules, and the link. Say that nothing is made or
   posted until he approves the plan on that page. Run `create` once: running it again makes a second routine.

Limits: avatars and budgets are set on the routine's page, because they spend money. Image carousels post to
Instagram; Broadcast has no TikTok connection yet. To change, pause or cancel a routine, use its page.
