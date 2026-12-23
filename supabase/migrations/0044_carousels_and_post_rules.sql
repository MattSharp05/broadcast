-- Image carousels and per-post routine rules (ADR 0014).

-- A carousel is a media row with slides: [{path, width, height, bytes, alt}] in order, 2 to 20 of
-- them, each a JPEG in the videos bucket. storage_path is the first slide's path. Null: a video.
alter table public.media_assets
  add column slides jsonb
    check (slides is null or (jsonb_typeof(slides) = 'array' and jsonb_array_length(slides) between 2 and 20));

-- What a Content Factory project makes.
alter table public.productions
  add column format text not null default 'video' check (format in ('video', 'carousel'));

-- Which post of its local day a slot is on its account (0 is the day's first), so the routine's
-- rule for that post applies (routines.config.pattern).
alter table public.routine_slots
  add column post_of_day integer not null default 0 check (post_of_day >= 0);

-- The slides handed to the fake provider; null for a video.
alter table public.fake_containers
  add column slide_urls text[];

-- A content API upload of a carousel: how many slides (their paths follow from the upload's id);
-- null for a video. storage_path is the first slide's.
alter table public.content_uploads
  add column slides integer check (slides is null or slides between 2 and 20);
