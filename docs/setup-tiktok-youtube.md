# Setting up TikTok and YouTube Shorts

Each Broadcast account (an Instagram account, with its slots and backlog) can link **one TikTok
account and one YouTube channel**. When one of its videos comes due, Broadcast posts it to
Instagram and, at the same moment, to the linked TikTok and YouTube Shorts (ADR 0010).

You do this once per platform (make the app, add 4 keys to Vercel), then once per account (click
**Link TikTok** / **Link YouTube** in the account's drawer).

Production URL used below: `https://broadcast-iota-murex.vercel.app`. If yours is different, use
it everywhere instead (it must match `APP_URL` in Vercel exactly).

| What | Value |
| --- | --- |
| TikTok redirect URI | `https://broadcast-iota-murex.vercel.app/api/connect/tiktok/callback` |
| Google redirect URI | `https://broadcast-iota-murex.vercel.app/api/connect/youtube/callback` |
| Privacy policy URL | `https://broadcast-iota-murex.vercel.app/privacy` |
| Terms of service URL | `https://broadcast-iota-murex.vercel.app/terms` |
| Vercel variables | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |

---

## 0. Before you start

1. Merge and deploy this change (migration `0021_channels.sql` runs in CI on main).
2. Open `https://broadcast-iota-murex.vercel.app/privacy` and `/terms` signed out: both pages must
   load. TikTok and Google check them.
3. Have ready: the TikTok account(s) you want to post to (with their logins), and the Google
   account that **owns** each YouTube channel (or is a Manager of a Brand Account channel).
4. Each YouTube channel must exist already (youtube.com → your avatar → Create a channel).
   Phone verification isn't needed: Shorts are well under the 15-minute limit.

---

## 1. TikTok

### 1.1 Make the app
1. Go to **developers.tiktok.com** and log in (any TikTok account; ideally your main one).
   If asked, create a developer organisation or use "Individual".
2. Top right **Manage apps** → **Connect an app** (or "Create app"). App type: **Web**. Name it
   `Broadcast`.
3. **App details** (fill in everything, TikTok rejects incomplete apps):
   - App icon: a 1024 × 1024 PNG (any logo).
   - Category: *Productivity* (or *Business*).
   - Description: "Schedules and publishes my own short videos to my own TikTok account."
   - Terms of Service URL: `https://broadcast-iota-murex.vercel.app/terms`
   - Privacy Policy URL: `https://broadcast-iota-murex.vercel.app/privacy`
   - Platforms: tick **Web**, Website URL `https://broadcast-iota-murex.vercel.app`.
     If TikTok asks you to verify the domain/URL, use the "URL prefix" method and follow its
     instructions (it gives a file or a DNS TXT record; tell Claude and it can add the file).
4. **Products** → **Add products**:
   - **Login Kit** → its settings → **Redirect URI** (Web):
     `https://broadcast-iota-murex.vercel.app/api/connect/tiktok/callback` (exactly, no trailing
     slash).
   - **Content Posting API** → turn on **Direct Post**. You do **not** need to verify a domain for
     "pull from URL": Broadcast uploads the file itself.
5. **Scopes** → add all five (Broadcast checks them and shows Needs attention if one is missing):
   `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish`, `video.list`.
6. Copy the **Client key** and **Client secret** (App details page, top).

### 1.2 Test before review (Sandbox mode)
TikTok lets you try the app before it is reviewed:
1. In the app, switch to **Sandbox** (toggle at the top) → **Create Sandbox**.
2. In the sandbox, add the same products, scopes and redirect URI as above.
3. **Target users** → add the TikTok account(s) you'll connect (max 10). Each one gets an
   invitation to accept in the TikTok app.
4. The sandbox has its **own** Client key and secret: use those in Vercel while testing (step 3),
   then swap in the production ones after approval.

### 1.3 Submit for review (to leave Sandbox)
1. Switch back to **Production** → **Submit for review**.
2. Explain the use: "A private scheduler. I connect my own TikTok account with Login Kit and the
   app posts my own videos at scheduled times with the Content Posting API (Direct Post). It reads
   my profile and follower count and my videos' view/like/comment/share counts to show me
   statistics. Only I can sign in."
3. TikTok asks for a **demo video** of the whole flow: screen-record opening Broadcast → Accounts →
   an account's **Details** → **Link TikTok** → TikTok's consent screen → back in Broadcast showing
   the linked TikTok → a post going out (from `/dev` "Run tick now" in Sandbox, or a real one).
4. Review usually takes a few days. You get an email.

### 1.4 The Content Posting API audit (for **public** posts)
Even after the app is approved, TikTok restricts an **unaudited** app:
- every post is **"Only me"** (private),
- the TikTok account must itself be **private** while posting (otherwise TikTok refuses with
  "unaudited client can only post to private accounts"; Broadcast shows that message),
- at most 5 accounts can post per day.

To post publicly, apply for the audit: developers.tiktok.com → your app → **Content Posting API**
→ **Apply for audit** (or the "Direct Post" audit form). Same explanation and demo video as above.
TikTok's sharing guidelines expect the app to show the creator's TikTok name and let them choose
privacy and interaction settings; if the auditor asks for that, tell Claude and it can add those
controls to the account drawer. Once audited, Broadcast posts publicly on its own (it uses
"Everyone" whenever TikTok offers it); nothing to change in Broadcast.

TikTok also caps posts per creator per day (about 15 through the API). When it's reached,
Broadcast waits and tries again later; the post doesn't fail.

---

## 2. YouTube Shorts (Google Cloud)

### 2.1 Project and API
1. Go to **console.cloud.google.com** with your Google account. Top bar → project picker →
   **New project** → name `Broadcast` → Create, then select it.
2. **APIs & Services → Library** → search **YouTube Data API v3** → **Enable**.

### 2.2 OAuth consent screen ("Google Auth Platform")
1. **APIs & Services → OAuth consent screen** (newer console: **Google Auth Platform → Branding**).
   Click **Get started**.
2. App name `Broadcast`, support email: yours. Audience: **External**. Contact email: yours.
   Agree and **Create**.
3. **Branding**: App home page `https://broadcast-iota-murex.vercel.app`, Privacy policy
   `https://broadcast-iota-murex.vercel.app/privacy`, Terms `…/terms`. Authorized domains:
   `broadcast-iota-murex.vercel.app` (if Google refuses a `vercel.app` subdomain, add your own
   domain to Vercel first and use that, or skip it: Google only needs it for verification).
4. **Data access → Add or remove scopes**: add
   `https://www.googleapis.com/auth/youtube.upload` and `https://www.googleapis.com/auth/youtube`.
   Save.
5. **Audience → Test users** → add every Google account that owns a channel you'll link.
6. **Important: Audience → Publishing status → Publish app** ("In production"). While it says
   *Testing*, Google expires Broadcast's access **every 7 days**. In production but unverified,
   you'll see "Google hasn't verified this app" when connecting: click **Advanced → Go to
   Broadcast (unsafe)**. That's fine for your own use (fewer than 100 users). You don't need
   Google's brand verification unless you want that warning gone.

### 2.3 OAuth client
1. **APIs & Services → Credentials → Create credentials → OAuth client ID** (newer console:
   **Google Auth Platform → Clients → Create client**).
2. Application type **Web application**, name `Broadcast web`.
3. Authorized redirect URIs → **Add URI**:
   `https://broadcast-iota-murex.vercel.app/api/connect/youtube/callback`.
   (No JavaScript origins needed.)
4. **Create**, then copy the **Client ID** and **Client secret**.

### 2.4 The YouTube API audit (for **public** Shorts)
Google locks every video uploaded by an **unaudited** API project created after July 2020 to
**private**, whatever Broadcast asks. Broadcast still uploads and then sets the video to public;
until the audit passes, YouTube keeps it private (you'll see it in YouTube Studio).

Apply: search "YouTube API Services – Audit and Quota Extension Form" (support.google.com →
YouTube API Services). Give the Cloud project number (Cloud console → project settings), say it's
a private tool that uploads your own Shorts to your own channel, link the privacy policy, and
attach screenshots/the demo video of linking and posting. It takes from a few days to a few weeks.
The same form raises the daily upload quota if you ever need more.

---

## 3. Vercel

1. vercel.com → team *mattsharp05's projects* → project **broadcast** → **Settings → Environment
   Variables**. Add, for **Production**:

   | Name | Value |
   | --- | --- |
   | `TIKTOK_CLIENT_KEY` | TikTok Client key (sandbox key while testing) |
   | `TIKTOK_CLIENT_SECRET` | TikTok Client secret |
   | `GOOGLE_CLIENT_ID` | Google OAuth Client ID (ends in `.apps.googleusercontent.com`) |
   | `GOOGLE_CLIENT_SECRET` | Google OAuth Client secret |

   `TOKEN_ENC_KEY` and `APP_URL` are already set (Instagram uses them); check that `APP_URL` is
   exactly `https://broadcast-iota-murex.vercel.app` (no trailing slash), because the redirect
   URIs are built from it.
2. **Deployments → latest → ⋯ → Redeploy** so the new variables load.

If a variable is missing, **Link TikTok/YouTube** opens a page saying which one.

---

## 4. Link the channels (per Broadcast account)

1. Open Broadcast (Live workspace, not Sandbox) → **Accounts** → the account's **Details**.
2. Scroll to **Also posts to**.
3. **Link TikTok** → a pop-up opens TikTok → log in **as the TikTok account for this brand** →
   tick every permission → **Authorize**. The pop-up closes; TikTok shows **Ready**.
   - If a different TikTok account is logged in in that browser, log out of tiktok.com first.
4. **Link YouTube** → Google sign-in → choose the Google account; if it manages several channels,
   Google asks which **channel** (pick this brand's) → "unverified app" warning → Advanced → Go to
   Broadcast → **tick both YouTube boxes** → Continue. YouTube shows **Ready**.
5. The account's row on the Accounts tab now reads `Instagram · TikTok · YouTube`.

From now on, every video this account posts goes out on all three. Each copy has its own status,
retries and stats; they appear on the **Posts** tab as separate posts (one per platform), so you
can compare platforms. A failure on one platform doesn't hold up the others.

Repeat for each Broadcast account. One TikTok/YouTube account can only be linked to one
Broadcast account.

---

## 5. Check it works

1. Queue a test video on the account (Add content) for a few minutes from now, or use a post
   that's due.
2. After it goes out, Posts tab: three rows (Instagram, TikTok, YouTube) for the same video.
   Activity log line: "Also posting to TikTok @… and YouTube @…".
3. TikTok: open the app → your profile; before the audit it's an "Only me" video.
4. YouTube Studio → Content → Shorts: the video is there (private until Google's audit).

## 6. Day to day

- **Access**: TikTok's access renews itself (a year at a time); Google's doesn't expire as long
  as the consent screen is *In production*. If either is revoked, the channel shows **Needs
  attention** in the drawer and its copies pause; click **Reconnect** there.
- **A channel that needs attention** doesn't get new videos (so a reconnect doesn't dump a backlog
  on it). Instagram keeps posting.
- **Unlink** removes the channel and its post history from Broadcast; videos already on
  TikTok/YouTube stay there.
- **Captions**: TikTok gets the full caption. YouTube's title is the caption's first line without
  hashtags plus `#Shorts` (max 100 characters); the description is the full caption.
- **Video format**: 9:16 (1080 × 1920), MP4 (H.264 + AAC), up to 3 minutes for a Short (60 s is
  safest for TikTok/YouTube reach). AI-made videos are flagged as AI content on both platforms.
- **Sandbox**: real TikTok/YouTube can't be linked there. The `linked-channels` scenario on `/dev`
  shows the fan-out with a fake channel.

## Troubleshooting

| What you see | Fix |
| --- | --- |
| "TikTok isn't set up on this server yet" | Add `TIKTOK_CLIENT_KEY`/`SECRET` in Vercel and redeploy. |
| TikTok page "redirect_uri mismatch" / error 10007 | The Login Kit redirect URI must be exactly `…/api/connect/tiktok/callback`, and the sandbox/production keys must match the mode the URI was added to. |
| "Unaudited client can only post to private accounts" | Set the TikTok account to private, or finish the Content Posting API audit. |
| Google "Error 400: redirect_uri_mismatch" | Add `…/api/connect/youtube/callback` to the OAuth client's Authorized redirect URIs; check `APP_URL`. |
| Google "Access blocked: app not completed verification" | Add the Google account under Audience → Test users, or publish the app (2.2 step 6). |
| "Google didn't give Broadcast lasting access" | myaccount.google.com → Security → Third-party connections → remove Broadcast, then Link YouTube again. |
| "This Google account has no YouTube channel" | Create the channel, or pick the right account/channel at sign-in. |
| YouTube videos stay private | Expected until the YouTube API audit passes (2.4). |
| YouTube channel needs attention after a week | The consent screen is still in *Testing*: publish it (2.2 step 6) and Reconnect. |
