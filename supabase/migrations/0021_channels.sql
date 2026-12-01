-- TikTok and YouTube Shorts as linked channels (ADR 0010).
--
-- A Broadcast account (a social_accounts row without a parent, today an Instagram account) keeps
-- its slots, backlog and tags. It can link one TikTok and one YouTube channel: each is its own
-- social_accounts row with `parent_account_id` set, its own token, status and stats. When one of
-- the account's posts comes due, the scheduler adds a mirror post (same video and caption) on each
-- ready channel, `parent_post_id` pointing at the original, so one video goes out in three places.

alter type public.platform add value if not exists 'tiktok';
alter type public.platform add value if not exists 'youtube';

-- ───────────────────────────── linked channels ─────────────────────────────

alter table public.social_accounts
  add column parent_account_id uuid,
  add constraint social_accounts_parent_fk foreign key (parent_account_id, workspace_id)
    references public.social_accounts (id, workspace_id) on delete cascade,
  add constraint social_accounts_parent_not_self check (parent_account_id is null or parent_account_id <> id);

-- One channel per platform per account.
create unique index social_accounts_parent_platform_uniq
  on public.social_accounts (parent_account_id, platform)
  where parent_account_id is not null;
create index social_accounts_parent_idx on public.social_accounts (parent_account_id);

-- One level only: a channel can't have channels, and an account with channels can't become one.
create function public.check_channel_parent() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_account_id is not null then
    if exists (
      select 1 from public.social_accounts p
      where p.id = new.parent_account_id and p.parent_account_id is not null
    ) then
      raise exception 'A linked channel can''t have channels of its own.';
    end if;
    if exists (select 1 from public.social_accounts c where c.parent_account_id = new.id) then
      raise exception 'An account with linked channels can''t become a channel.';
    end if;
  end if;
  return new;
end;
$$;

create trigger social_accounts_channel_parent
  before insert or update of parent_account_id on public.social_accounts
  for each row execute function public.check_channel_parent();

-- ───────────────────────────── mirror posts ─────────────────────────────

alter table public.posts
  add column parent_post_id uuid,
  add constraint posts_parent_fk foreign key (parent_post_id, workspace_id)
    references public.posts (id, workspace_id) on delete set null (parent_post_id);

-- Never twice: a post is mirrored to a channel at most once. (A plain unique constraint: posts
-- without a parent have a null parent_post_id, and nulls never clash.)
alter table public.posts
  add constraint posts_parent_account_uniq unique (parent_post_id, account_id);

-- ───────────────────────────── connecting a channel ─────────────────────────────

-- A connect attempt for a TikTok or YouTube channel names the account it links to.
alter table public.oauth_states
  add column parent_account_id uuid,
  add foreign key (parent_account_id, workspace_id)
    references public.social_accounts (id, workspace_id) on delete cascade;

-- ───────────────────────────── short-lived access tokens ─────────────────────────────

-- TikTok (24 h) and Google (1 h) access tokens come with a refresh token. `expires_at` stays
-- "when access ends unless renewed" (the refresh token's expiry for TikTok; null for Google,
-- whose refresh tokens don't expire on a schedule); `access_expires_at` is the access token's
-- own expiry, and the scheduler renews it on use (src/lib/scheduler/provider-account.ts).
alter table public.oauth_credentials add column access_expires_at timestamptz;
