-- QuéComo · Personal physical activity routine and its one-off changes (roadmap 6b,
-- PRODUCT_SPEC §114, ADR 0017).
--
-- Personal data: every row belongs to ONE user and only that user can read or change it. There is
-- no household_id on purpose: sharing a household (and its menu) never exposes a member's training.
--
-- Model:
-- - activity_routines: a recurring activity (weekdays + time). Sessions are NOT stored one by one;
--   the app expands them for the dates it shows (src/domain/activity). Each row is a *version*
--   valid from valid_from to valid_to: editing a routine that already has past sessions closes the
--   old version yesterday and starts a new one today, so past weeks keep what really happened.
-- - activity_overrides: one-off changes for a single date.
--     cancelled → a routine session does not happen that day.
--     changed   → a routine session happens with other values and/or on another date (plan_date);
--                 null fields inherit the routine's values. A moved session only exists on its new
--                 date, so it is never counted twice.
--     extra     → a one-off activity without routine.
--   At most one override per routine session (routine_id, occurrence_date).
-- - user_meal_times: optional usual meal times used to place pre/post-workout guidance.

-- ---------------------------------------------------------------------------
-- Routines
-- ---------------------------------------------------------------------------
create table public.activity_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  activity_type text not null check (activity_type in (
    'strength', 'running', 'cardio', 'team_sport', 'swimming', 'cycling', 'yoga_mobility', 'other')),
  -- ISO weekdays, 1 = Monday … 7 = Sunday. Sorted and without duplicates (trigger below).
  weekdays smallint[] not null
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  -- Local wall-clock time. Null = the time varies ("Partido · hora variable").
  start_time time,
  duration_minutes smallint check (duration_minutes between 5 and 600),
  intensity text not null default 'moderate' check (intensity in ('low', 'moderate', 'high')),
  notes text check (char_length(notes) <= 300),
  valid_from date not null,
  valid_to date,
  -- Paused from this date on (inclusive). Earlier sessions still count; resuming starts a new
  -- version so the paused days stay paused in the history.
  paused_from date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (valid_to is null or valid_to >= valid_from),
  check (paused_from is null or paused_from >= valid_from)
);

create index activity_routines_user_idx on public.activity_routines (user_id, valid_from);

create trigger activity_routines_set_updated_at
  before update on public.activity_routines
  for each row execute function public.set_updated_at();

create or replace function public.activity_routines_normalise()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.weekdays := array(select distinct d from unnest(new.weekdays) as d order by d);
  new.name := btrim(new.name);
  return new;
end;
$$;

create trigger activity_routines_normalise
  before insert or update on public.activity_routines
  for each row execute function public.activity_routines_normalise();

-- A cap per person against runaway clients (current and past versions together).
create or replace function public.check_activity_routine_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.activity_routines r where r.user_id = new.user_id) >= 200 then
    raise exception 'QC_ACTIVITY_LIMIT';
  end if;
  return new;
end;
$$;

create trigger activity_routines_limit
  before insert on public.activity_routines
  for each row execute function public.check_activity_routine_limit();

-- ---------------------------------------------------------------------------
-- One-off changes
-- ---------------------------------------------------------------------------
create table public.activity_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null check (status in ('cancelled', 'changed', 'extra')),
  routine_id uuid,
  -- The routine session this override replaces (its original date).
  occurrence_date date,
  -- The date the activity actually happens (for cancelled, the original date).
  plan_date date not null,
  name text check (char_length(btrim(name)) between 1 and 60),
  activity_type text check (activity_type in (
    'strength', 'running', 'cardio', 'team_sport', 'swimming', 'cycling', 'yoga_mobility', 'other')),
  start_time time,
  duration_minutes smallint check (duration_minutes between 5 and 600),
  intensity text check (intensity in ('low', 'moderate', 'high')),
  notes text check (char_length(notes) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The routine must be the same person's.
  foreign key (routine_id, user_id)
    references public.activity_routines (id, user_id) on delete cascade,
  unique (routine_id, occurrence_date),
  check ((status = 'extra') = (routine_id is null)),
  check ((routine_id is null) = (occurrence_date is null)),
  check (status <> 'cancelled' or (plan_date = occurrence_date and name is null
    and activity_type is null and start_time is null and duration_minutes is null
    and intensity is null and notes is null)),
  check (status <> 'changed' or abs(plan_date - occurrence_date) <= 7),
  check (status <> 'extra' or (name is not null and activity_type is not null
    and intensity is not null))
);

create index activity_overrides_user_date_idx on public.activity_overrides (user_id, plan_date);
create index activity_overrides_occurrence_idx
  on public.activity_overrides (user_id, occurrence_date);

create trigger activity_overrides_set_updated_at
  before update on public.activity_overrides
  for each row execute function public.set_updated_at();

-- A routine override must point at a real session of that routine version, so a change can never
-- create a second copy of a session or hang off a day the routine does not train.
create or replace function public.activity_overrides_validate()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.activity_routines;
begin
  if new.routine_id is not null then
    select * into r from public.activity_routines where id = new.routine_id;
    if not found
      or not (extract(isodow from new.occurrence_date)::smallint = any (r.weekdays))
      or new.occurrence_date < r.valid_from
      or (r.valid_to is not null and new.occurrence_date > r.valid_to) then
      raise exception 'QC_ACTIVITY_OCCURRENCE';
    end if;
  end if;
  new.name := nullif(btrim(new.name), '');
  if (select count(*) from public.activity_overrides o
      where o.user_id = new.user_id and o.plan_date = new.plan_date and o.id <> new.id) >= 20 then
    raise exception 'QC_ACTIVITY_LIMIT';
  end if;
  return new;
end;
$$;

create trigger activity_overrides_validate
  before insert or update on public.activity_overrides
  for each row execute function public.activity_overrides_validate();

-- ---------------------------------------------------------------------------
-- Usual meal times (optional)
-- ---------------------------------------------------------------------------
create table public.user_meal_times (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  breakfast time,
  lunch time,
  snack time,
  dinner time,
  updated_at timestamptz not null default now()
);

create trigger user_meal_times_set_updated_at
  before update on public.user_meal_times
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Saving a routine (create, edit, pause, resume) keeping the history.
-- p_today is the person's local date (the server runs in UTC); it may differ from the server's
-- date by one day at most.
-- Editing a version that already has past sessions (valid_from < p_today) closes it yesterday and
-- inserts a new version from today. One-off changes of today and later move to the new version
-- when that day still has a session; otherwise a cancellation is dropped and a change is kept as
-- a one-off activity with the values it had, so nothing the person planned disappears.
-- ---------------------------------------------------------------------------
create or replace function public.save_activity_routine(
  p_id uuid,
  p_today date,
  p_name text,
  p_activity_type text,
  p_weekdays smallint[],
  p_start_time time,
  p_duration_minutes smallint,
  p_intensity text,
  p_notes text,
  p_paused boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.activity_routines;
  v_id uuid;
  v_paused_from date;
begin
  if v_uid is null then raise exception 'QC_NOT_AUTHENTICATED'; end if;
  if p_today is null or abs(p_today - current_date) > 1 then raise exception 'QC_ACTIVITY_DATE'; end if;

  if p_id is null then
    insert into public.activity_routines (user_id, name, activity_type, weekdays, start_time,
      duration_minutes, intensity, notes, valid_from, paused_from)
    values (v_uid, p_name, p_activity_type, p_weekdays, p_start_time, p_duration_minutes,
      p_intensity, p_notes, p_today, case when p_paused then p_today end)
    returning id into v_id;
    return v_id;
  end if;

  select * into v_old from public.activity_routines
    where id = p_id and user_id = v_uid and (valid_to is null or valid_to >= p_today)
    for update;
  if not found then raise exception 'QC_ACTIVITY_GONE'; end if;

  -- Keep an earlier pause date; pause from today otherwise.
  v_paused_from := case
    when not p_paused then null
    when v_old.paused_from is not null and v_old.paused_from <= p_today then v_old.paused_from
    else p_today end;

  if v_old.valid_from >= p_today then
    update public.activity_routines set name = p_name, activity_type = p_activity_type,
      weekdays = p_weekdays, start_time = p_start_time, duration_minutes = p_duration_minutes,
      intensity = p_intensity, notes = p_notes,
      paused_from = case when p_paused then greatest(v_paused_from, valid_from) end
      where id = p_id;
    v_id := p_id;
  elsif p_paused and v_old.paused_from is null
      and (v_old.name, v_old.activity_type, v_old.weekdays, v_old.start_time,
           v_old.duration_minutes, v_old.intensity, v_old.notes)
        is not distinct from
          (btrim(p_name), p_activity_type,
           array(select distinct d from unnest(p_weekdays) as d order by d),
           p_start_time, p_duration_minutes, p_intensity, p_notes) then
    -- Only pausing: the past is untouched, no new version needed.
    update public.activity_routines set paused_from = p_today where id = p_id;
    return p_id;
  else
    update public.activity_routines set valid_to = p_today - 1,
      paused_from = case when paused_from > p_today - 1 then null else paused_from end
      where id = p_id;
    insert into public.activity_routines (user_id, name, activity_type, weekdays, start_time,
      duration_minutes, intensity, notes, valid_from, paused_from)
    values (v_uid, p_name, p_activity_type, p_weekdays, p_start_time, p_duration_minutes,
      p_intensity, p_notes, p_today, case when p_paused then p_today end)
    returning id into v_id;
  end if;

  -- Future one-off changes follow the routine when their day still has a session.
  -- (Moved first with occurrence_date cleared to avoid the validation trigger on stale days.)
  -- Changes whose day no longer has a session become one-off activities with their values.
  update public.activity_overrides o set status = 'extra', routine_id = null,
      occurrence_date = null,
      name = coalesce(o.name, v_old.name),
      activity_type = coalesce(o.activity_type, v_old.activity_type),
      start_time = coalesce(o.start_time, v_old.start_time),
      duration_minutes = coalesce(o.duration_minutes, v_old.duration_minutes),
      intensity = coalesce(o.intensity, v_old.intensity),
      notes = coalesce(o.notes, v_old.notes)
    where o.routine_id = p_id and o.occurrence_date >= p_today and o.status = 'changed'
      and not (extract(isodow from o.occurrence_date)::smallint = any (p_weekdays));
  delete from public.activity_overrides o
    where o.routine_id = p_id and o.occurrence_date >= p_today and o.status = 'cancelled'
      and not (extract(isodow from o.occurrence_date)::smallint = any (p_weekdays));
  if v_id <> p_id then
    update public.activity_overrides o set routine_id = v_id
      where o.routine_id = p_id and o.occurrence_date >= p_today;
  end if;
  return v_id;
end;
$$;

-- Deleting a routine: sessions from today on disappear (with their one-off changes); past weeks
-- keep the sessions that already happened. A routine created today is removed completely.
create or replace function public.end_activity_routine(p_id uuid, p_today date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old public.activity_routines;
begin
  if v_uid is null then raise exception 'QC_NOT_AUTHENTICATED'; end if;
  if p_today is null or abs(p_today - current_date) > 1 then raise exception 'QC_ACTIVITY_DATE'; end if;
  select * into v_old from public.activity_routines
    where id = p_id and user_id = v_uid and (valid_to is null or valid_to >= p_today)
    for update;
  if not found then raise exception 'QC_ACTIVITY_GONE'; end if;
  if v_old.valid_from >= p_today then
    delete from public.activity_routines where id = p_id;
  else
    delete from public.activity_overrides where routine_id = p_id and occurrence_date >= p_today;
    update public.activity_routines set valid_to = p_today - 1,
      paused_from = case when paused_from > p_today - 1 then null else paused_from end
      where id = p_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and RLS: only the owner, ever. Routines are written through the functions above
-- (security invoker, so the policies below still apply inside them).
-- ---------------------------------------------------------------------------
alter table public.activity_routines enable row level security;
alter table public.activity_overrides enable row level security;
alter table public.user_meal_times enable row level security;

revoke all on public.activity_routines, public.activity_overrides, public.user_meal_times
  from anon, authenticated;

grant select on public.activity_routines to authenticated;
grant insert (user_id, name, activity_type, weekdays, start_time, duration_minutes, intensity,
  notes, valid_from, paused_from) on public.activity_routines to authenticated;
grant update (name, activity_type, weekdays, start_time, duration_minutes, intensity, notes,
  valid_to, paused_from) on public.activity_routines to authenticated;
grant delete on public.activity_routines to authenticated;

grant select, delete on public.activity_overrides to authenticated;
grant insert (status, routine_id, occurrence_date, plan_date, name, activity_type, start_time,
  duration_minutes, intensity, notes) on public.activity_overrides to authenticated;
grant update (status, routine_id, occurrence_date, plan_date, name, activity_type, start_time,
  duration_minutes, intensity, notes) on public.activity_overrides to authenticated;

grant select, delete on public.user_meal_times to authenticated;
grant insert (breakfast, lunch, snack, dinner) on public.user_meal_times to authenticated;
grant update (breakfast, lunch, snack, dinner) on public.user_meal_times to authenticated;

create policy "activity_routines: own read" on public.activity_routines
  for select to authenticated using (user_id = (select auth.uid()));
create policy "activity_routines: own insert" on public.activity_routines
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "activity_routines: own update" on public.activity_routines
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "activity_routines: own delete" on public.activity_routines
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "activity_overrides: own read" on public.activity_overrides
  for select to authenticated using (user_id = (select auth.uid()));
create policy "activity_overrides: own insert" on public.activity_overrides
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "activity_overrides: own update" on public.activity_overrides
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "activity_overrides: own delete" on public.activity_overrides
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "user_meal_times: own read" on public.user_meal_times
  for select to authenticated using (user_id = (select auth.uid()));
create policy "user_meal_times: own insert" on public.user_meal_times
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "user_meal_times: own update" on public.user_meal_times
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "user_meal_times: own delete" on public.user_meal_times
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on function public.save_activity_routine(uuid, date, text, text, smallint[], time,
  smallint, text, text, boolean) from public, anon;
grant execute on function public.save_activity_routine(uuid, date, text, text, smallint[], time,
  smallint, text, text, boolean) to authenticated;
revoke all on function public.end_activity_routine(uuid, date) from public, anon;
grant execute on function public.end_activity_routine(uuid, date) to authenticated;

-- Realtime: the person's other devices see changes live. Realtime applies the RLS above, so
-- household mates receive nothing. The publication only exists on Supabase (skipped in PGlite).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.activity_routines, public.activity_overrides, public.user_meal_times;
  end if;
end;
$$;
