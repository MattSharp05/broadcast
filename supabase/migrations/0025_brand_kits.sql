-- Brand kits (ADR 0011, BC-47): a brand carries its idea, promise, kit and voiceover; its logo and
-- profile pictures are brand_assets in the private `media` bucket under brands/<brand_id>/.
--
-- * The shape of `kit` is code (src/lib/domain/brand-kit.ts); an empty kit ('{}') is valid, so
--   existing brands keep working as before.
-- * kit_version goes up on every kit change (src/lib/db/brands.ts), so a video's recipe can name
--   the kit it followed.

alter table public.brands
  add column idea text not null default '' check (length(idea) <= 2000),
  add column promise text not null default '' check (length(promise) <= 200),
  add column kit jsonb not null default '{}'::jsonb check (jsonb_typeof(kit) = 'object'),
  add column kit_version integer not null default 0 check (kit_version >= 0),
  add column voice_key text references public.factory_voices (key) on delete set null;

create type public.brand_asset_kind as enum ('logo', 'profile_picture', 'banner');
create type public.brand_asset_format as enum ('svg', 'png');

create table public.brand_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null,
  kind public.brand_asset_kind not null,
  -- Which platform a picture is sized for (instagram, tiktok, youtube); null for the logo.
  platform text check (platform is null or platform in ('instagram', 'tiktok', 'youtube')),
  format public.brand_asset_format not null,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  storage_path text not null,
  chosen boolean not null default false,
  created_at timestamptz not null default now(),
  unique (storage_path),
  -- Each asset's file sits under its own brand's folder.
  check (storage_path like 'brands/' || brand_id::text || '/%'),
  foreign key (brand_id, workspace_id)
    references public.brands (id, workspace_id) on delete cascade
);

create index brand_assets_brand_idx on public.brand_assets (brand_id, kind);

grant select, insert, update, delete on public.brand_assets to authenticated;

alter table public.brand_assets enable row level security;

create policy allowed_user_all on public.brand_assets for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));
