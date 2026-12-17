-- QuéComo · Weekly menu and shared shopping list (roadmap 6 and 7, PRODUCT_SPEC §9, §10, §28,
-- §29, §108; ADR 0016).
-- Scope of this first version (Aída, 10/12/2026): the menu holds recipes and free text; the
-- shopping list is generated from the menu and also takes items added by hand. Household products
-- (§108.2) come later as a new `kind`, without reshaping these tables.
-- Every row belongs to a household and is visible/editable by its members only; child rows carry
-- household_id with composite foreign keys so they can never point at another household's data.

-- ---------------------------------------------------------------------------
-- Menu entries: one row per dish planned on a day and meal. Several per meal (§9).
-- ---------------------------------------------------------------------------
create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  -- Calendar date, never a timestamp: no day shifts from time zones (§28, §46).
  plan_date date not null,
  meal_slot text not null check (meal_slot in ('breakfast', 'lunch', 'snack', 'dinner')),
  -- recipe: a recipe of the household with its own servings. text: free text ("Pizza fuera").
  -- Future kinds (product, leftover, eating_out) are added to this check (§108.1).
  kind text not null check (kind in ('recipe', 'text')),
  recipe_id uuid,
  -- For recipes, a snapshot of the recipe title (kept if the recipe is deleted later).
  title text not null check (char_length(btrim(title)) between 1 and 120),
  servings numeric(6, 2) check (servings > 0 and servings <= 100),
  position integer not null default 0 check (position between 0 and 1000),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  -- Deleting a recipe keeps the entry (history) and only clears the link.
  foreign key (recipe_id, household_id)
    references public.recipes (id, household_id) on delete set null (recipe_id),
  check (kind <> 'recipe' or servings is not null),
  check (kind <> 'text' or recipe_id is null)
);

create index meal_plan_entries_household_date_idx
  on public.meal_plan_entries (household_id, plan_date, meal_slot, position);
create index meal_plan_entries_recipe_idx on public.meal_plan_entries (recipe_id);

create trigger meal_plan_entries_set_updated_at
  before update on public.meal_plan_entries
  for each row execute function public.set_updated_at();

-- Recipe entries take the recipe title as their title, so the client cannot store a misleading one.
create or replace function public.meal_plan_entry_recipe_title()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.recipe_id is not null then
    select r.title into new.title from public.recipes r
      where r.id = new.recipe_id and r.household_id = new.household_id;
    if not found then raise exception 'QC_FORBIDDEN'; end if;
  end if;
  return new;
end;
$$;

create trigger meal_plan_entries_recipe_title
  before insert on public.meal_plan_entries
  for each row execute function public.meal_plan_entry_recipe_title();

-- A cap per day against runaway clients, with plenty of room (4 meals × 25 dishes).
create or replace function public.check_meal_plan_day_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.meal_plan_entries e
      where e.household_id = new.household_id and e.plan_date = new.plan_date) >= 100 then
    raise exception 'QC_MEAL_PLAN_LIMIT';
  end if;
  return new;
end;
$$;

create trigger meal_plan_entries_day_limit
  before insert on public.meal_plan_entries
  for each row execute function public.check_meal_plan_day_limit();

-- ---------------------------------------------------------------------------
-- Shopping lists: several per household; the active one is the latest not archived (§29).
-- ---------------------------------------------------------------------------
create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  -- Menu range the list was last generated from, and the menu entries the person left out.
  date_from date,
  date_to date,
  excluded_entry_ids uuid[] not null default '{}' check (cardinality(excluded_entry_ids) <= 1000),
  generated_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id),
  check ((date_from is null) = (date_to is null)),
  check (date_to is null or (date_to >= date_from and date_to - date_from <= 62))
);

create index shopping_lists_household_idx
  on public.shopping_lists (household_id, archived_at, created_at desc);

create trigger shopping_lists_set_updated_at
  before update on public.shopping_lists
  for each row execute function public.set_updated_at();

create or replace function public.check_shopping_list_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.shopping_lists l
      where l.household_id = new.household_id and l.archived_at is null) >= 20 then
    raise exception 'QC_SHOPPING_LIST_LIMIT';
  end if;
  return new;
end;
$$;

create trigger shopping_lists_limit
  before insert on public.shopping_lists
  for each row execute function public.check_shopping_list_limit();

-- ---------------------------------------------------------------------------
-- Shopping list items (§10, §29).
-- manual: added by a person; never touched by generation.
-- generated: computed from the menu; identified by merge_key (normalised name + unit family) so
--   regenerating updates the same row instead of duplicating it (§10.3).
-- Generated rows keep what the menu asks for in generated_quantity, separate from quantity (what
-- the list shows and what was bought), so a person's correction or a purchase is never lost and
-- the app can show "the menu now asks for more" (§10.3).
-- ---------------------------------------------------------------------------
create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  household_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  quantity numeric(12, 3) check (quantity > 0 and quantity < 1000000),
  unit text check (char_length(unit) <= 30),
  category text not null default 'other' check (category in (
    'produce', 'meat_fish', 'dairy_eggs', 'bakery', 'grains_legumes', 'pantry', 'frozen',
    'drinks', 'household', 'other')),
  status text not null default 'pending' check (status in ('pending', 'bought', 'at_home')),
  origin text not null default 'manual' check (origin in ('manual', 'generated')),
  merge_key text check (char_length(merge_key) <= 260),
  generated_quantity numeric(12, 3) check (generated_quantity > 0 and generated_quantity < 1000000),
  -- true once a person changes the name, quantity or unit of a generated item.
  edited boolean not null default false,
  note text check (char_length(note) <= 300),
  -- Where a generated amount comes from: [{entry_id, recipe_id, title, date, slot, servings,
  -- quantity, unit, text}]. A snapshot for display; recipes may change later.
  sources jsonb not null default '[]'::jsonb
    check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 50000),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (list_id, household_id)
    references public.shopping_lists (id, household_id) on delete cascade,
  unique (list_id, merge_key),
  check ((origin = 'generated') = (merge_key is not null)),
  check (origin = 'generated' or (generated_quantity is null and sources = '[]'::jsonb))
);

create index shopping_list_items_list_idx on public.shopping_list_items (list_id, category, name);

create or replace function public.shopping_list_items_touch()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger shopping_list_items_touch
  before update on public.shopping_list_items
  for each row execute function public.shopping_list_items_touch();

create or replace function public.check_shopping_item_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.shopping_list_items i where i.list_id = new.list_id) >= 500 then
    raise exception 'QC_SHOPPING_ITEM_LIMIT';
  end if;
  return new;
end;
$$;

create trigger shopping_list_items_limit
  before insert on public.shopping_list_items
  for each row execute function public.check_shopping_item_limit();

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------
alter table public.meal_plan_entries enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_list_items enable row level security;

revoke all on public.meal_plan_entries, public.shopping_lists, public.shopping_list_items
  from public, anon, authenticated;

grant select, delete on public.meal_plan_entries to authenticated;
grant insert (household_id, plan_date, meal_slot, kind, recipe_id, title, servings, position, notes)
  on public.meal_plan_entries to authenticated;
-- Moving, resizing and renaming; the kind and the recipe of an entry never change.
grant update (plan_date, meal_slot, title, servings, position, notes)
  on public.meal_plan_entries to authenticated;

grant select, delete on public.shopping_lists to authenticated;
grant insert (household_id, title) on public.shopping_lists to authenticated;
grant update (title, archived_at) on public.shopping_lists to authenticated;

grant select, delete on public.shopping_list_items to authenticated;
-- People add manual items only; generated ones come from sync_shopping_list().
grant insert (list_id, household_id, name, quantity, unit, category, note)
  on public.shopping_list_items to authenticated;
grant update (name, quantity, unit, category, status, note, edited)
  on public.shopping_list_items to authenticated;

create policy "meal_plan_entries: members read" on public.meal_plan_entries
  for select to authenticated using (public.is_household_member(household_id));
create policy "meal_plan_entries: members insert" on public.meal_plan_entries
  for insert to authenticated with check (public.is_household_member(household_id));
create policy "meal_plan_entries: members update" on public.meal_plan_entries
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "meal_plan_entries: members delete" on public.meal_plan_entries
  for delete to authenticated using (public.is_household_member(household_id));

create policy "shopping_lists: members read" on public.shopping_lists
  for select to authenticated using (public.is_household_member(household_id));
create policy "shopping_lists: members insert" on public.shopping_lists
  for insert to authenticated with check (public.is_household_member(household_id));
create policy "shopping_lists: members update" on public.shopping_lists
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "shopping_lists: members delete" on public.shopping_lists
  for delete to authenticated using (public.is_household_member(household_id));

create policy "shopping_list_items: members read" on public.shopping_list_items
  for select to authenticated using (public.is_household_member(household_id));
create policy "shopping_list_items: members insert" on public.shopping_list_items
  for insert to authenticated with check (public.is_household_member(household_id));
create policy "shopping_list_items: members update" on public.shopping_list_items
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "shopping_list_items: members delete" on public.shopping_list_items
  for delete to authenticated using (public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- sync_shopping_list: (re)generate the menu part of a list in one transaction (§10.3).
-- The client computes the items (pure domain code, src/domain/shopping) and sends them; this
-- function only merges, so running it twice with the same input gives the same list.
--   · new key → new generated item;
--   · existing key → generated_quantity and sources refreshed; quantity/unit/name follow the
--     menu only while the item is pending and nobody edited it; category is never overwritten;
--   · key no longer in the menu → deleted if pending and unedited, otherwise kept and detached
--     (no sources, no generated_quantity) so bought items and corrections never vanish;
--   · manual items are never touched.
-- SECURITY DEFINER because generated columns are not writable by clients; it checks membership
-- itself and only touches the given list of the caller's household.
-- ---------------------------------------------------------------------------
create or replace function public.sync_shopping_list(
  p_list_id uuid,
  p_date_from date,
  p_date_to date,
  p_excluded uuid[],
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
  v_keys text[];
  v_added integer := 0;
  v_updated integer := 0;
  v_removed integer := 0;
  v_kept integer := 0;
  v_item jsonb;
  v_existing public.shopping_list_items%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'QC_NOT_AUTHENTICATED'; end if;

  select l.household_id into v_household from public.shopping_lists l
    where l.id = p_list_id for update;
  if v_household is null or not public.is_household_member(v_household) then
    raise exception 'QC_FORBIDDEN';
  end if;
  if p_date_from is null or p_date_to is null or p_date_to < p_date_from
     or p_date_to - p_date_from > 62 then
    raise exception 'QC_SHOPPING_RANGE';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'QC_SHOPPING_ITEM_LIMIT';
  end if;
  if cardinality(coalesce(p_excluded, '{}')) > 1000 then raise exception 'QC_FORBIDDEN'; end if;

  select coalesce(array_agg(e ->> 'merge_key'), '{}') into v_keys
    from jsonb_array_elements(p_items) e;
  if exists (select 1 from unnest(v_keys) k where k is null or char_length(k) not between 1 and 260)
     or cardinality(v_keys) <> (select count(distinct k) from unnest(v_keys) k) then
    raise exception 'QC_FORBIDDEN';
  end if;

  update public.shopping_lists set
    date_from = p_date_from,
    date_to = p_date_to,
    excluded_entry_ids = coalesce(p_excluded, '{}'),
    generated_at = now()
  where id = p_list_id;

  delete from public.shopping_list_items i
    where i.list_id = p_list_id and i.origin = 'generated' and i.status = 'pending'
      and not i.edited and not (i.merge_key = any (v_keys));
  get diagnostics v_removed = row_count;

  update public.shopping_list_items i set generated_quantity = null, sources = '[]'::jsonb
    where i.list_id = p_list_id and i.origin = 'generated' and not (i.merge_key = any (v_keys))
      and (i.generated_quantity is not null or i.sources <> '[]'::jsonb);
  get diagnostics v_kept = row_count;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_existing from public.shopping_list_items i
      where i.list_id = p_list_id and i.merge_key = v_item ->> 'merge_key';
    if not found then
      insert into public.shopping_list_items (
        list_id, household_id, name, quantity, unit, category, origin, merge_key,
        generated_quantity, sources
      ) values (
        p_list_id, v_household, btrim(v_item ->> 'name'), (v_item ->> 'quantity')::numeric,
        nullif(btrim(v_item ->> 'unit'), ''), coalesce(v_item ->> 'category', 'other'),
        'generated', v_item ->> 'merge_key', (v_item ->> 'quantity')::numeric,
        coalesce(v_item -> 'sources', '[]'::jsonb)
      );
      v_added := v_added + 1;
    else
      update public.shopping_list_items i set
        generated_quantity = (v_item ->> 'quantity')::numeric,
        sources = coalesce(v_item -> 'sources', '[]'::jsonb),
        name = case when i.edited then i.name else btrim(v_item ->> 'name') end,
        quantity = case when i.edited or i.status <> 'pending' then i.quantity
                        else (v_item ->> 'quantity')::numeric end,
        unit = case when i.edited or i.status <> 'pending' then i.unit
                    else nullif(btrim(v_item ->> 'unit'), '') end
      where i.id = v_existing.id
        and (i.generated_quantity is distinct from (v_item ->> 'quantity')::numeric
             or i.sources is distinct from coalesce(v_item -> 'sources', '[]'::jsonb)
             or (not i.edited and i.name is distinct from btrim(v_item ->> 'name')));
      if found then v_updated := v_updated + 1; end if;
    end if;
  end loop;

  return jsonb_build_object(
    'added', v_added, 'updated', v_updated, 'removed', v_removed, 'kept', v_kept
  );
end;
$$;

revoke all on function public.sync_shopping_list(uuid, date, date, uuid[], jsonb) from public, anon;
grant execute on function public.sync_shopping_list(uuid, date, date, uuid[], jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: members see each other's changes live (§29). Realtime applies the RLS above.
-- The publication only exists on Supabase (skipped in PGlite checks).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime
      add table public.meal_plan_entries, public.shopping_lists, public.shopping_list_items;
  end if;
end;
$$;
