import type { GeneratedItem, RecipeForShopping } from '@/domain/shopping/generate';
import type { ShoppingCategory } from '@/domain/shopping/categories';
import { supabase } from '@/lib/supabase/client';
import type { Database, Json } from '@/lib/supabase/database.types';
import { unwrap } from '@/lib/supabase/errors';

type Tables = Database['public']['Tables'];
export type ShoppingList = Tables['shopping_lists']['Row'];
export type ShoppingItem = Tables['shopping_list_items']['Row'];
export type ShoppingStatus = 'pending' | 'bought' | 'at_home';

export async function fetchLists(householdId: string): Promise<ShoppingList[]> {
  const { data, error } = await supabase
    .from('shopping_lists')
    .select('*')
    .eq('household_id', householdId)
    .is('archived_at', null)
    .order('created_at', { ascending: false });
  return unwrap({ data, error });
}

export async function createList(householdId: string, title: string): Promise<ShoppingList> {
  const { data, error } = await supabase
    .from('shopping_lists')
    .insert({ household_id: householdId, title })
    .select('*')
    .single();
  return unwrap({ data, error });
}

export async function updateList(id: string, patch: Tables['shopping_lists']['Update']) {
  const { error } = await supabase.from('shopping_lists').update(patch).eq('id', id);
  unwrap({ data: null, error });
}

export async function fetchItems(listId: string): Promise<ShoppingItem[]> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .select('*')
    .eq('list_id', listId)
    .order('name');
  return unwrap({ data, error });
}

export interface NewItem {
  list_id: string;
  household_id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  category: ShoppingCategory;
}

export async function addItem(item: NewItem): Promise<ShoppingItem> {
  const { data, error } = await supabase
    .from('shopping_list_items')
    .insert(item)
    .select('*')
    .single();
  return unwrap({ data, error });
}

export async function updateItem(id: string, patch: Tables['shopping_list_items']['Update']) {
  const { error } = await supabase.from('shopping_list_items').update(patch).eq('id', id);
  unwrap({ data: null, error });
}

export async function deleteItems(ids: string[]) {
  const { error } = await supabase.from('shopping_list_items').delete().in('id', ids);
  unwrap({ data: null, error });
}

/** Recipes (with ingredients) needed to generate a list from the menu. */
export async function fetchRecipesForShopping(ids: string[]): Promise<RecipeForShopping[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('recipes')
    .select(
      'id, title, base_servings, recipe_ingredients(name, original_text, quantity, unit, scalable, optional, position)',
    )
    .in('id', ids);
  const rows = unwrap({ data, error });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    base_servings: Number(row.base_servings),
    ingredients: [...row.recipe_ingredients]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        name: i.name,
        original_text: i.original_text,
        quantity: i.quantity === null ? null : Number(i.quantity),
        unit: i.unit,
        scalable: i.scalable,
        optional: i.optional,
      })),
  }));
}

export interface SyncSummary {
  added: number;
  updated: number;
  removed: number;
  kept: number;
}

export async function syncList(input: {
  listId: string;
  from: string;
  to: string;
  excluded: string[];
  items: GeneratedItem[];
}): Promise<SyncSummary> {
  const { data, error } = await supabase.rpc('sync_shopping_list', {
    p_list_id: input.listId,
    p_date_from: input.from,
    p_date_to: input.to,
    p_excluded: input.excluded,
    p_items: input.items as unknown as Json,
  });
  return unwrap({ data, error }) as unknown as SyncSummary;
}
