# 0010: TikTok and YouTube Shorts as linked channels

## Context
Matthew wants one Broadcast account to post every video to three places: Instagram, TikTok and
YouTube Shorts. Until now a `social_accounts` row was one Instagram account with its own slots,
backlog, posts, token, health and stats, and the whole scheduler (publish machine, never-twice
checks, quota, retries, stats, reconnect) works per row.

## Decision
- **Channels are accounts with a parent.** `social_accounts.parent_account_id` links a TikTok or
  YouTube account (a *channel*) to the Broadcast account that owns the slots and the backlog (today
  the Instagram account). One level only (trigger), one channel per platform per account (unique
  index). Each channel keeps its own token, status, followers and stats, so everything per account
  that exists already (health, reconnect, stats, quota) works for channels unchanged.
- **Mirror posts.** When one of the account's posts is claimed for publishing, the publish step
  first adds a *mirror post* on each **ready** channel: the same video, caption and tags, pinned at
  that moment, `parent_post_id` = the original (`src/lib/domain/channels.ts`). `posts
  (parent_post_id, account_id)` is unique, so a post is mirrored to a channel at most once however
  often the step runs. The mirror then goes through the normal publish machine on its own; a
  TikTok outage never holds Instagram up, or the other way round. Mirrors exist before the original
  moves, so the video file isn't deleted until every copy is out (`deletePublishedVideo` counts
  them). A channel that needs attention gets no mirror (a reconnect would otherwise post a pile of
  old videos at once); the job log says so.
- **The queue lives on the account only.** The canvas, the Accounts table and every account picker
  (Content Factory, routines, the content API) show accounts, not channels. Channels show on their
  account's row ("Instagram · TikTok · YouTube") and in its drawer ("Also posts to": link, status,
  reconnect, unlink). The Posts tab lists mirrors as posts of their own, so each platform's stats
  can be compared.
- **TikTok** (`src/lib/providers/tiktok.ts`): Login Kit for Web; scopes `user.info.basic`,
  `user.info.profile`, `user.info.stats`, `video.publish`, `video.list`. Direct Post with
  FILE_UPLOAD (the server downloads the signed Storage URL and PUTs the bytes, since PULL_FROM_URL
  needs a verified domain). `creator_info` is asked before every post; the post is public when
  TikTok offers `PUBLIC_TO_EVERYONE`, else "Only me" (an unaudited app). The container is the
  `publish_id`; TikTok publishes by itself, and `status/fetch` says when it is live.
- **YouTube** (`src/lib/providers/youtube.ts`): Google OAuth (offline, consent) with
  `youtube.upload` + `youtube`; YouTube Data API v3. Two steps so a Short is never public twice:
  a resumable upload **private** (container = video id), then, once processed, `videos.update`
  switches it to public. Title: the caption's first line without hashtags, plus #Shorts.
- **Short-lived tokens.** TikTok (24 h) and Google (1 h) access tokens come with refresh tokens,
  stored encrypted in `oauth_credentials.refresh_token_enc` (ADR 0004). `access_expires_at` is the
  access token's expiry; the scheduler's token reader renews it on use and stores the new one.
  `expires_at` stays "access ends unless renewed": TikTok's refresh token (365 days, renewed by the
  refreshTokens step, which stores the new refresh token TikTok returns) or null for Google.
- **Connect routes**: `/api/connect/{tiktok,youtube}/{start,callback}`, the same state row +
  httpOnly cookie as Instagram (`src/app/api/connect/channel-flow.ts`); `?parent=<account>` links,
  `?account=<channel>` reconnects. Live only; the Sandbox uses a fake channel (scenario
  `linked-channels`).
- **Health check**: the once-a-minute connection check covers Instagram and TikTok. YouTube isn't
  checked (every read spends project quota); a revoked token shows at the next upload or refresh.

## Consequences
- Until TikTok audits the app, posts are "Only me", the TikTok account must be private, and at most
  5 users can post per day. Until Google audits the project, uploads stay private. Both audits are
  Matthew's to request (docs/setup-tiktok-youtube.md).
- If an account's own platform needs attention, its posts pause before they are claimed, so its
  channels don't get them either. A later change could move the slots to a platform-free account.
- Unlinking a channel deletes it, its token and its post history from Broadcast (posts already on
  the platform stay there).
