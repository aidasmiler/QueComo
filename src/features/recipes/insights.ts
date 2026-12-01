import { useMemo } from 'react';
import {
  dietFacts,
  isDietRestriction,
  recipeDietVerdict,
  type DietRestriction,
  type DietVerdict,
} from '@/domain/classification';
import { autoTags, type AutoTag } from '@/domain/recipes/auto-tags';
import { evaluateEquipment, type EquipmentEvaluation } from '@/domain/recipes/equipment';
import { effectiveTimes, type CookLogTimes, type EffectiveTimes } from '@/domain/recipes/estimates';
import { useCurrentUser } from '@/features/auth/auth-context';
import type { KitchenState } from '@/features/catalogs/api';
import { useCookTimes, useKitchen } from '@/features/catalogs/hooks';
import { useDietaryPreferences } from '@/features/profile/hooks';
import type { RecipeSummary } from './api';
import { totalMinutes } from './format';

export interface RecipeInsight {
  evaluation: EquipmentEvaluation;
  times: EffectiveTimes;
  autoTags: AutoTag[];
  /** Against the signed-in person's own restrictions (compatible when they have none). */
  diet: DietVerdict;
}

/** Diet verdict of a recipe for a set of restrictions, from its confirmed tags and ingredients. */
export function dietVerdict(
  recipe: Pick<RecipeSummary, 'tagKeys' | 'dietIngredients'>,
  restrictions: readonly DietRestriction[],
): DietVerdict {
  if (!restrictions.length) return { status: 'compatible' };
  const confirmed = new Set(
    recipe.tagKeys.filter((k) => k.startsWith('def:')).map((k) => k.slice(4)),
  );
  const facts = dietFacts(
    recipe.dietIngredients.map((i) => ({
      text: i.original_text,
      name: i.name ?? undefined,
      optional: i.optional,
    })),
  );
  return recipeDietVerdict(facts, restrictions, confirmed);
}

const EMPTY_KITCHEN: KitchenState = { configured: false, available: new Set() };

export function computeInsight(
  recipe: RecipeSummary,
  kitchen: KitchenState,
  logs: readonly CookLogTimes[],
  userId: string,
  restrictions: readonly DietRestriction[] = [],
): RecipeInsight {
  const times = effectiveTimes(
    { total: totalMinutes(recipe), active: recipe.active_minutes },
    logs,
    userId,
  );
  return {
    evaluation: evaluateEquipment(recipe.equipment, kitchen),
    times,
    autoTags: autoTags({
      totalMinutes: times.total.minutes,
      activeMinutes: times.active.minutes,
      difficulty: recipe.difficulty,
      equipment: recipe.equipment,
    }),
    diet: dietVerdict(recipe, restrictions),
  };
}

/** Availability, effective times and automatic tags of each recipe for the active household. */
export function useRecipeInsights(recipes: RecipeSummary[] | undefined) {
  const user = useCurrentUser();
  const kitchen = useKitchen();
  const cookTimes = useCookTimes();
  const preferences = useDietaryPreferences();
  const restrictions = useMemo(
    () =>
      (preferences.data ?? [])
        .filter((p) => p.kind === 'restriction')
        .map((p) => p.preset_key)
        .filter(isDietRestriction),
    [preferences.data],
  );
  const data = useMemo(() => {
    const byRecipe = new Map<string, CookLogTimes[]>();
    for (const log of cookTimes.data ?? []) {
      const list = byRecipe.get(log.recipe_id) ?? [];
      list.push(log);
      byRecipe.set(log.recipe_id, list);
    }
    return new Map(
      (recipes ?? []).map((recipe) => [
        recipe.id,
        computeInsight(
          recipe,
          kitchen.data ?? EMPTY_KITCHEN,
          byRecipe.get(recipe.id) ?? [],
          user.id,
          restrictions,
        ),
      ]),
    );
  }, [recipes, kitchen.data, cookTimes.data, user.id, restrictions]);
  return {
    insights: data,
    kitchen: kitchen.data,
    kitchenPending: kitchen.isPending,
    restrictions,
  };
}
