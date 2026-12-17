import type { MealSlot } from '@/domain/planner/week';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import { unwrap } from '@/lib/supabase/errors';

export type MealPlanEntry = Database['public']['Tables']['meal_plan_entries']['Row'];

export async function fetchMealPlan(
  householdId: string,
  from: string,
  to: string,
): Promise<MealPlanEntry[]> {
  const { data, error } = await supabase
    .from('meal_plan_entries')
    .select('*')
    .eq('household_id', householdId)
    .gte('plan_date', from)
    .lte('plan_date', to)
    .order('plan_date')
    .order('position')
    .order('created_at');
  return unwrap({ data, error });
}

export interface NewEntry {
  household_id: string;
  plan_date: string;
  meal_slot: MealSlot;
  kind: 'recipe' | 'text';
  recipe_id?: string | null;
  title: string;
  servings?: number | null;
  position?: number;
  notes?: string | null;
}

export async function addEntries(entries: NewEntry[]): Promise<MealPlanEntry[]> {
  const { data, error } = await supabase.from('meal_plan_entries').insert(entries).select('*');
  return unwrap({ data, error });
}

export async function updateEntry(
  id: string,
  patch: Database['public']['Tables']['meal_plan_entries']['Update'],
): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').update(patch).eq('id', id);
  unwrap({ data: null, error });
}

export async function deleteEntries(ids: string[]): Promise<void> {
  const { error } = await supabase.from('meal_plan_entries').delete().in('id', ids);
  unwrap({ data: null, error });
}
