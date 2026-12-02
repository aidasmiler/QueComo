/**
 * Recipe import drafts against the TEST Supabase project
 * (supabase/migrations/20261202120000_recipe_import_drafts.sql): household isolation, and
 * save_imported_recipe creating exactly one recipe while deleting the draft atomically.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { enabled, newUser, TEST_PROJECT, url, type Client } from './helpers';

type User = { client: Client; id: string };

const recipe = (household: string, steps = [{ body: 'Triturar.', timer_minutes: null }]) => ({
  household_id: household,
  title: 'Crema importada IT',
  base_servings: 2,
  ingredients: [{ original_text: '2 calabacines', quantity: 2, unit: null, name: 'calabacines' }],
  steps,
});

describe.skipIf(!enabled)('recipe import drafts (test project)', () => {
  let owner: User;
  let member: User;
  let outsider: User;
  let household: string;

  beforeAll(async () => {
    expect(url).toContain(TEST_PROJECT);
    [owner, member, outsider] = await Promise.all([
      newUser('dr-own'),
      newUser('dr-mem'),
      newUser('dr-out'),
    ]);
    household = (await owner.client.rpc('create_household', { p_name: 'Cocina D' })).data!;
    await outsider.client.rpc('create_household', { p_name: 'Cocina O' });
    const invitation = await owner.client.rpc('create_household_invitation', {
      p_household_id: household,
    });
    await member.client.rpc('accept_household_invitation', { p_token: invitation.data![0]!.token });
  }, 30_000);

  const newDraft = async () =>
    (
      await owner.client
        .from('recipe_import_drafts')
        .insert({
          household_id: household,
          method: 'url',
          status: 'pending',
          source_url: 'https://example.com/crema',
        })
        .select('id')
        .single()
    ).data!.id;

  it('members share drafts and outsiders cannot see or change them', async () => {
    const id = await newDraft();
    const seen = await member.client.from('recipe_import_drafts').select('id').eq('id', id);
    expect(seen.data).toHaveLength(1);
    const hidden = await outsider.client.from('recipe_import_drafts').select('id').eq('id', id);
    expect(hidden.data ?? []).toHaveLength(0);
    const change = await outsider.client
      .from('recipe_import_drafts')
      .update({ title: 'hack' })
      .eq('id', id)
      .select('id');
    expect(change.data ?? []).toHaveLength(0);
    const insert = await outsider.client
      .from('recipe_import_drafts')
      .insert({ household_id: household, method: 'text' });
    expect(insert.error).not.toBeNull();
  });

  it('an invalid recipe keeps the draft', async () => {
    const id = await newDraft();
    const result = await owner.client.rpc('save_imported_recipe', {
      p_draft_id: id,
      p_recipe: recipe(household, []),
    });
    expect(result.error?.message).toContain('QC_RECIPE_STEPS');
    const still = await owner.client.from('recipe_import_drafts').select('id').eq('id', id);
    expect(still.data).toHaveLength(1);
  });

  it('confirming creates one recipe, deletes the draft and cannot be repeated', async () => {
    const id = await newDraft();
    const first = await member.client.rpc('save_imported_recipe', {
      p_draft_id: id,
      p_recipe: recipe(household),
    });
    expect(first.error).toBeNull();
    const second = await owner.client.rpc('save_imported_recipe', {
      p_draft_id: id,
      p_recipe: recipe(household),
    });
    expect(second.error?.message).toContain('QC_IMPORT_DRAFT_GONE');
    const recipes = await owner.client
      .from('recipes')
      .select('id')
      .eq('household_id', household)
      .eq('title', 'Crema importada IT');
    expect(recipes.data).toHaveLength(1);
    const gone = await owner.client.from('recipe_import_drafts').select('id').eq('id', id);
    expect(gone.data ?? []).toHaveLength(0);
  });

  it('outsiders cannot confirm a draft of another household', async () => {
    const id = await newDraft();
    const result = await outsider.client.rpc('save_imported_recipe', {
      p_draft_id: id,
      p_recipe: recipe(household),
    });
    expect(result.error?.message).toContain('QC_FORBIDDEN');
  });
});
