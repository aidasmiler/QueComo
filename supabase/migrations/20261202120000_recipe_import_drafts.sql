-- QuéComo · Recipe import drafts ("Guardar para revisar después", ADR 0011).
-- A draft keeps what the person saved while importing a recipe (a link, the pasted or dictated
-- text, and the form as they left it) until they come back to review it. Drafts are NOT recipes:
-- they never appear in the recipe list, the planner or the shopping list. A draft becomes a
-- recipe only through save_imported_recipe(), which deletes the draft and creates the recipe in
-- the same transaction, so a draft can never produce two recipes.
-- Scope: like recipes, drafts belong to a household and are visible/editable by its members only.

create table public.recipe_import_drafts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  -- How it started: pasted text, dictation, or a link (web page or social post).
  method text not null check (method in ('text', 'dictation', 'url')),
  -- pending: a link saved without extracting anything yet; ready: content to review;
  -- attention: the extraction failed or left required parts empty.
  status text not null default 'ready' check (status in ('pending', 'ready', 'attention')),
  source_url text check (source_url ~* '^https?://' and char_length(source_url) <= 2000),
  -- The text as received (pasted, dictated or caption). Never copied to the recipe.
  original_text text check (char_length(original_text) <= 30000),
  -- Shown in the list; mirrors the form title (may be empty while pending).
  title text check (char_length(title) <= 120),
  -- Form values, rejected suggestions, review notes and what the last import filled (so a retry
  -- can refresh untouched fields and keep the person's edits). Validated again by the client.
  form jsonb check (form is null or (jsonb_typeof(form) = 'object' and octet_length(form::text) <= 200000)),
  -- Last extraction problem, as a short code the client translates.
  error text check (char_length(error) <= 60),
  attempts integer not null default 0 check (attempts between 0 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method <> 'url' or source_url is not null)
);

create index recipe_import_drafts_household_idx
  on public.recipe_import_drafts (household_id, updated_at desc);

create trigger recipe_import_drafts_set_updated_at
  before update on public.recipe_import_drafts
  for each row execute function public.set_updated_at();

-- At most 100 open drafts per household: enough for a family, a cap against runaway clients.
create or replace function public.check_recipe_import_draft_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.recipe_import_drafts d
      where d.household_id = new.household_id) >= 100 then
    raise exception 'QC_IMPORT_DRAFT_LIMIT';
  end if;
  return new;
end;
$$;

create trigger recipe_import_drafts_limit
  before insert on public.recipe_import_drafts
  for each row execute function public.check_recipe_import_draft_limit();

alter table public.recipe_import_drafts enable row level security;

revoke all on public.recipe_import_drafts from public, anon, authenticated;
grant select, delete on public.recipe_import_drafts to authenticated;
grant insert (household_id, method, status, source_url, original_text, title, form, error,
  attempts) on public.recipe_import_drafts to authenticated;
-- household_id, method and created_by never change after creation.
grant update (status, source_url, original_text, title, form, error, attempts)
  on public.recipe_import_drafts to authenticated;

create policy "recipe_import_drafts: members read" on public.recipe_import_drafts
  for select to authenticated using (public.is_household_member(household_id));
create policy "recipe_import_drafts: members insert" on public.recipe_import_drafts
  for insert to authenticated with check (
    public.is_household_member(household_id) and created_by = (select auth.uid())
  );
create policy "recipe_import_drafts: members update" on public.recipe_import_drafts
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "recipe_import_drafts: members delete" on public.recipe_import_drafts
  for delete to authenticated using (public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- save_imported_recipe: confirm a draft. Deletes the draft and creates the recipe atomically
-- (save_recipe runs with the caller's rights and validations). If the draft is already gone
-- (confirmed on another device, discarded, double tap), nothing is created: QC_IMPORT_DRAFT_GONE.
-- ---------------------------------------------------------------------------
create or replace function public.save_imported_recipe(p_draft_id uuid, p_recipe jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_household uuid := (p_recipe ->> 'household_id')::uuid;
  v_deleted uuid;
begin
  if v_uid is null then raise exception 'QC_NOT_AUTHENTICATED'; end if;
  -- Only new recipes come from a draft.
  if nullif(p_recipe ->> 'id', '') is not null then raise exception 'QC_FORBIDDEN'; end if;
  if v_household is null or not public.is_household_member(v_household) then
    raise exception 'QC_FORBIDDEN';
  end if;
  delete from public.recipe_import_drafts d
  where d.id = p_draft_id and d.household_id = v_household
  returning d.id into v_deleted;
  if v_deleted is null then raise exception 'QC_IMPORT_DRAFT_GONE'; end if;
  return public.save_recipe(p_recipe);
end;
$$;

revoke all on function public.save_imported_recipe(uuid, jsonb) from public, anon;
grant execute on function public.save_imported_recipe(uuid, jsonb) to authenticated;
