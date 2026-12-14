-- The guided brand set-up (ADR 0011, BC-50): a brand is set up in steps, each run by a Claude
-- Code session that posts 2–5 options; Matthew picks one (written into the brand at once) or
-- leaves a note for a redo.
--
-- * brand_setup_steps: one row per brand and step; `attempt` counts the sessions fired for it.
--   `options` holds the current attempt's options, `picked` the one Matthew chose.
-- * factory_tokens.brand_id: a session's token is for exactly one video, routine, brand, or the
--   workspace's insights, so a brand token can't call the factory, planner or readings APIs.
-- * The `brands` bucket holds brand files (logos, previews, profile pictures) under
--   brands/<brand_id>/, like brand_assets.storage_path. Private; read through signed URLs.
--
-- Numbered 0080 so the playbook programme's migrations (0041…) keep their own range.

create type public.brand_setup_step as enum
  ('name', 'palette', 'type', 'logo', 'voice', 'rules', 'profiles');
create type public.brand_setup_status as enum
  ('pending', 'running', 'waiting', 'approved', 'failed');

create table public.brand_setup_steps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null,
  step public.brand_setup_step not null,
  status public.brand_setup_status not null default 'pending',
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  picked jsonb check (picked is null or jsonb_typeof(picked) = 'object'),
  -- Matthew's note for the next attempt (a redo), passed to the session as NOTE=.
  note text check (note is null or length(note) <= 2000),
  -- What the page says about the step (a session's failure, "paste the prompt…").
  message text check (message is null or length(message) <= 2000),
  attempt integer not null default 0 check (attempt >= 0),
  session_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, step),
  foreign key (brand_id, workspace_id)
    references public.brands (id, workspace_id) on delete cascade
);

create trigger brand_setup_steps_updated_at before update on public.brand_setup_steps
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.brand_setup_steps to authenticated;

alter table public.brand_setup_steps enable row level security;

create policy allowed_user_all on public.brand_setup_steps for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));

-- ───────────────────────────── brand tokens ─────────────────────────────

alter table public.factory_tokens add column brand_id uuid;
alter table public.factory_tokens
  add constraint factory_tokens_brand_fk foreign key (brand_id, workspace_id)
  references public.brands (id, workspace_id) on delete cascade;
alter table public.factory_tokens drop constraint factory_tokens_one_scope;
alter table public.factory_tokens
  add constraint factory_tokens_one_scope
  check (num_nonnulls(production_id, routine_id, brand_id) + insights::int = 1);

-- ───────────────────────────── storage ─────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brands', 'brands', false, 10485760, array['image/svg+xml', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy brands_allowed_user_select on storage.objects for select to authenticated
  using (bucket_id = 'brands' and (select public.is_allowed_user()));
create policy brands_allowed_user_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'brands' and (select public.is_allowed_user()));
create policy brands_allowed_user_update on storage.objects for update to authenticated
  using (bucket_id = 'brands' and (select public.is_allowed_user()))
  with check (bucket_id = 'brands' and (select public.is_allowed_user()));
create policy brands_allowed_user_delete on storage.objects for delete to authenticated
  using (bucket_id = 'brands' and (select public.is_allowed_user()));
