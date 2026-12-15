/**
 * Builds the menu part of a shopping list (PRODUCT_SPEC §10, §29, §108.4). Pure, no I/O.
 *
 * - Recipes → their ingredients scaled to the planned servings (the recipe is never modified).
 * - Free text entries → nothing (not enough information to buy anything).
 * - Optional ingredients are left out; qualitative ones ("sal al gusto") appear once, without an
 *   amount, unless the same ingredient is already on the list with one.
 * - Amounts are added only within the same unit family (see units.ts); each generated item keeps
 *   where every part of its amount comes from.
 * The result is deterministic, so generating twice from the same menu gives the same items, and
 * the database merges them by merge_key (sync_shopping_list) without duplicates.
 */

import { scaleQuantity } from '@/domain/recipes/quantity';
import type { MealSlot } from '@/domain/planner/week';
import { guessCategory, type ShoppingCategory } from './categories';
import { cleanName, looksPlural, normaliseName } from './names';
import { canonicalUnit, roundAmount } from './units';

export interface PlanEntryForShopping {
  id: string;
  kind: string;
  recipe_id: string | null;
  title: string;
  plan_date: string;
  meal_slot: MealSlot | string;
  servings: number | null;
}

export interface RecipeForShopping {
  id: string;
  title: string;
  base_servings: number;
  ingredients: {
    name: string;
    original_text: string;
    quantity: number | null;
    unit: string | null;
    scalable: boolean;
    optional: boolean;
  }[];
}

export interface ItemSource {
  entry_id: string;
  recipe_id: string;
  title: string;
  date: string;
  slot: string;
  servings: number;
  /** Amount in the item's stored unit, or null for qualitative amounts. */
  quantity: number | null;
  unit: string | null;
  text: string;
}

export interface GeneratedItem {
  merge_key: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  category: ShoppingCategory;
  sources: ItemSource[];
}

export interface GenerationResult {
  items: GeneratedItem[];
  /** Recipe entries whose recipe no longer exists (deleted): nothing could be added for them. */
  missingRecipes: PlanEntryForShopping[];
  /** Optional ingredients left out, for the preview. */
  skippedOptional: number;
}

interface Bucket {
  key: string;
  normalised: string;
  names: string[];
  total: number | null;
  unit: string | null;
  family: string;
  sources: ItemSource[];
}

/** Items for the given entries (already filtered by range and exclusions). */
export function generateShoppingItems(
  entries: PlanEntryForShopping[],
  recipes: Map<string, RecipeForShopping>,
): GenerationResult {
  const buckets = new Map<string, Bucket>();
  const missingRecipes: PlanEntryForShopping[] = [];
  let skippedOptional = 0;

  const sorted = [...entries].sort(
    (a, b) =>
      a.plan_date.localeCompare(b.plan_date) ||
      String(a.meal_slot).localeCompare(String(b.meal_slot)) ||
      a.id.localeCompare(b.id),
  );

  for (const entry of sorted) {
    if (entry.kind !== 'recipe') continue;
    const recipe = entry.recipe_id ? recipes.get(entry.recipe_id) : undefined;
    if (!recipe) {
      missingRecipes.push(entry);
      continue;
    }
    const servings = entry.servings ?? recipe.base_servings;
    for (const ingredient of recipe.ingredients) {
      if (ingredient.optional) {
        skippedOptional += 1;
        continue;
      }
      const name = cleanName(ingredient.name || ingredient.original_text);
      const normalised = normaliseName(name);
      if (!normalised) continue;
      const scaled = scaleQuantity(ingredient, recipe.base_servings, servings);
      const canonical = canonicalUnit(ingredient.unit);
      const amount = scaled === null ? null : roundAmount(scaled * canonical.factor);
      const familyKey =
        amount === null
          ? 'q'
          : canonical.family === 'other'
            ? `x:${canonical.unit ?? ''}`
            : (canonical.unit ?? 'u');
      const key = `${normalised}|${familyKey}`;
      const source: ItemSource = {
        entry_id: entry.id,
        recipe_id: recipe.id,
        title: recipe.title,
        date: entry.plan_date,
        slot: String(entry.meal_slot),
        servings,
        quantity: amount,
        unit: amount === null ? null : canonical.unit,
        text: ingredient.original_text,
      };
      const bucket = buckets.get(key);
      if (bucket) {
        if (bucket.total !== null && amount !== null) bucket.total = bucket.total + amount;
        bucket.names.push(name);
        bucket.sources.push(source);
      } else {
        buckets.set(key, {
          key,
          normalised,
          names: [name],
          total: amount,
          unit: amount === null ? null : canonical.unit,
          family: familyKey,
          sources: [source],
        });
      }
    }
  }

  // A qualitative amount ("sal al gusto") folds into the same ingredient with an amount.
  for (const bucket of [...buckets.values()]) {
    if (bucket.family !== 'q') continue;
    const withAmount = [...buckets.values()].find(
      (other) => other !== bucket && other.normalised === bucket.normalised,
    );
    if (withAmount) {
      withAmount.sources.push(...bucket.sources);
      buckets.delete(bucket.key);
    }
  }

  const items = [...buckets.values()]
    .map((bucket): GeneratedItem => {
      const total = bucket.total === null ? null : roundAmount(bucket.total);
      return {
        merge_key: bucket.key.slice(0, 260),
        name: displayName(bucket, total),
        quantity: total,
        unit: bucket.unit,
        category: guessCategory(bucket.names[0] ?? bucket.normalised),
        sources: bucket.sources,
      };
    })
    .sort((a, b) => a.merge_key.localeCompare(b.merge_key));

  return { items, missingRecipes, skippedOptional };
}

/** "3 cebollas", "1 cebolla": the plural wording only when there is more than one unit. */
function displayName(bucket: Bucket, total: number | null): string {
  const first = bucket.names[0] ?? bucket.normalised;
  const many = total !== null && bucket.family === 'u' && total > 1;
  const preferred = bucket.names.find((name) => looksPlural(name) === many);
  const chosen = preferred ?? first;
  return chosen.charAt(0).toLocaleUpperCase() + chosen.slice(1);
}

/** Entries of the menu that go into a list: in range and not left out by the person. */
export function entriesInRange<T extends { id: string; plan_date: string }>(
  entries: T[],
  from: string,
  to: string,
  excluded: ReadonlySet<string> = new Set(),
): T[] {
  return entries.filter((e) => e.plan_date >= from && e.plan_date <= to && !excluded.has(e.id));
}
