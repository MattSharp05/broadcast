-- Claude tokens used to make each Content Factory video (ADR 0010 → Tokens). A session's hook in
-- video-editor reports its running totals per model (docs/factory-api.md → Usage); a report
-- replaces that session's earlier one, so repeating it never double counts.
create table public.factory_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  production_id uuid not null,
  session_id text not null check (length(session_id) between 1 and 200),
  model text not null check (length(model) between 1 and 100),
  -- The step the session was started for (STEP=…), or 'all' for a routine's video.
  step text,
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  cache_read_tokens bigint not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens bigint not null default 0 check (cache_write_tokens >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (production_id, session_id, model),
  foreign key (production_id, workspace_id)
    references public.productions (id, workspace_id) on delete cascade
);

create index factory_usage_workspace_idx on public.factory_usage (workspace_id);

create trigger factory_usage_updated_at before update on public.factory_usage
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.factory_usage to authenticated;
alter table public.factory_usage enable row level security;
create policy allowed_user_all on public.factory_usage for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));

-- Tokens per posted video: the production that made a post, summed over its sessions and models.
create or replace function public.tracking_video_tokens(p_workspace_id uuid)
returns table (
  post_id uuid,
  production_id uuid,
  input_tokens bigint,
  output_tokens bigint,
  cache_read_tokens bigint,
  cache_write_tokens bigint,
  sessions bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.post_id, p.id,
    sum(u.input_tokens)::bigint,
    sum(u.output_tokens)::bigint,
    sum(u.cache_read_tokens)::bigint,
    sum(u.cache_write_tokens)::bigint,
    count(distinct u.session_id)::bigint
  from public.productions p
  join public.factory_usage u on u.production_id = p.id and u.workspace_id = p.workspace_id
  where p.workspace_id = p_workspace_id and p.post_id is not null
  group by p.post_id, p.id
$$;

grant execute on function public.tracking_video_tokens(uuid) to authenticated, service_role;
