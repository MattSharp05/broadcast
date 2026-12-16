-- What happened in a routine (ADR 0009 → History): every change of a slot's status or reason,
-- every change of the routine's status, and every error the builder hit, kept in order. A slot
-- keeps only its latest reason (`routine_slots.message`), so without this a routine that posted
-- 5 of its 10 videos can't say what happened to the other five, or when.
--
-- * Triggers write the slot and routine events, so every writer (the tick, a checkpoint's nudge,
--   Skip, Cancel, Approve) is recorded. Errors come from the builder (`kind = 'error'`).
-- * Only updates are recorded: the app inserts slots as open and routines as draft, and moves
--   between open and planned aren't recorded either (laying out and planning 400 slots isn't
--   history). Everything after that is. Scenarios seed their history rows themselves.
-- * Cascades from routines (and slots), so reset_sandbox() clears it with the Sandbox's routines.

create table public.routine_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  routine_id uuid not null,
  -- The slot it is about; null for the routine's own events.
  slot_id uuid,
  at timestamptz not null default now(),
  -- slot: a slot's status or reason changed. routine: the routine's status or note changed.
  -- error: the builder failed on this routine (or slot) and will try again next tick.
  kind text not null check (kind in ('slot', 'routine', 'error')),
  -- The new status (a slot's or the routine's); null for errors.
  status text,
  message text check (length(message) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (routine_id, workspace_id)
    references public.routines (id, workspace_id) on delete cascade,
  foreign key (slot_id, workspace_id)
    references public.routine_slots (id, workspace_id) on delete cascade
);

create index routine_events_routine_idx on public.routine_events (routine_id, at);
create index routine_events_slot_idx on public.routine_events (slot_id, at) where slot_id is not null;
create index routine_events_workspace_idx on public.routine_events (workspace_id);

grant select, insert, update, delete on public.routine_events to authenticated;
alter table public.routine_events enable row level security;
create policy allowed_user_all on public.routine_events for all to authenticated
  using ((select public.is_allowed_user())) with check ((select public.is_allowed_user()));

-- ───────────────────────────── slot events ─────────────────────────────

create or replace function public.log_routine_slot_event() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is not distinct from old.status
        and new.message is not distinct from old.message then
    return new;
  elsif new.status in ('open', 'planned') and old.status in ('open', 'planned') then
    return new;
  end if;
  insert into public.routine_events (workspace_id, routine_id, slot_id, at, kind, status, message)
  values (new.workspace_id, new.routine_id, new.id, now(), 'slot', new.status,
          left(new.message, 1000));
  return new;
end;
$$;

revoke all on function public.log_routine_slot_event() from public, anon, authenticated;

create trigger routine_slots_log_event
  after update of status, message on public.routine_slots
  for each row execute function public.log_routine_slot_event();

-- ───────────────────────────── routine events ─────────────────────────────

create or replace function public.log_routine_event() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is not distinct from old.status
     and (new.plan_message is not distinct from old.plan_message or new.plan_message is null) then
    return new;
  end if;
  insert into public.routine_events (workspace_id, routine_id, at, kind, status, message)
  values (new.workspace_id, new.id, now(), 'routine', new.status,
          case
            when new.plan_message is distinct from old.plan_message then left(new.plan_message, 1000)
          end);
  return new;
end;
$$;

revoke all on function public.log_routine_event() from public, anon, authenticated;

create trigger routines_log_event
  after update of status, plan_message on public.routines
  for each row execute function public.log_routine_event();

-- ───────────────────────────── slot counts ─────────────────────────────

-- How many slots of each routine are in each status, for Tracking's routine card ("5 of 10
-- posted · 3 skipped · 2 missed") without reading every slot. Runs as the caller (RLS applies).
create or replace function public.routine_slot_counts(p_workspace_id uuid)
returns table (routine_id uuid, status text, n bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.routine_id, s.status, count(*)
  from public.routine_slots s
  where s.workspace_id = p_workspace_id
  group by s.routine_id, s.status;
$$;

grant execute on function public.routine_slot_counts(uuid) to authenticated, service_role;
