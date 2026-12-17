import { Lightbulb, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import type { IdeaTag, MealHint } from '@/domain/activity/guidance';
import type { MealSlot } from '@/domain/planner/week';
import { useAddEntries, useHouseholdId } from '@/features/planner/hooks';
import type { RecipeSummary } from '@/features/recipes/api';
import { useRecipes } from '@/features/recipes/hooks';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';

function matchesIdea(recipe: RecipeSummary, tag: IdeaTag): boolean {
  switch (tag) {
    case 'high_protein':
      return recipe.tagKeys.includes('def:high_protein');
    case 'snack':
    case 'light':
      return (
        recipe.tagKeys.includes('def:afternoon_snack') ||
        recipe.tagKeys.includes('def:snack') ||
        recipe.tagKeys.includes('def:breakfast')
      );
    case 'quick':
      return recipe.total_minutes !== null && recipe.total_minutes <= 30;
  }
}

/** Up to three recipes of the household that fit the hint (all its idea tags). */
function useIdeas(ideas: IdeaTag[]) {
  const recipes = useRecipes();
  return useMemo(() => {
    if (ideas.length === 0) return [];
    return (recipes.data ?? [])
      .filter((r) => !r.archived_at && ideas.every((tag) => matchesIdea(r, tag)))
      .slice(0, 3);
  }, [recipes.data, ideas]);
}

/**
 * A short, explainable hint on a meal before or after training (§114.5). It never changes the
 * menu: recipe ideas are only added when the person taps them.
 */
export function MealHints({
  hints,
  date,
  slot,
  nextPosition,
  compact = false,
}: {
  hints: MealHint[];
  date: string;
  slot: MealSlot;
  nextPosition: number;
  compact?: boolean;
}) {
  if (hints.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {hints.map((hint) => (
        <HintLine
          key={`${hint.activityKey}:${hint.kind}`}
          hint={hint}
          date={date}
          slot={slot}
          nextPosition={nextPosition}
          compact={compact}
        />
      ))}
    </div>
  );
}

function HintLine({
  hint,
  date,
  slot,
  nextPosition,
  compact,
}: {
  hint: MealHint;
  date: string;
  slot: MealSlot;
  nextPosition: number;
  compact: boolean;
}) {
  const { t } = useTranslation(['activity', 'planner']);
  const [open, setOpen] = useState(false);
  const title = t(`hint.${hint.kind}`, { name: hint.activityName });
  return (
    <div
      data-testid="meal-hint"
      className={cn(
        'bg-accent-soft/60 text-fg rounded-md',
        compact ? 'px-1.5 py-1 text-xs' : 'px-3 py-2 text-sm',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-2 text-left"
      >
        <Lightbulb
          aria-hidden="true"
          className={cn('text-accent-strong mt-0.5 shrink-0', compact ? 'size-3' : 'size-4')}
        />
        <span className={cn('min-w-0 flex-1 font-semibold', compact && 'line-clamp-2')}>
          {title}
        </span>
        {!compact && (
          <span className="text-accent-strong shrink-0 text-xs font-semibold underline">
            {open ? t('hint.hide') : t('hint.show')}
          </span>
        )}
      </button>
      {open && !compact && (
        <HintDetails hint={hint} date={date} slot={slot} nextPosition={nextPosition} />
      )}
      {/* The week grid's cells are narrow: the explanation opens in a dialog there. */}
      {compact && (
        <Dialog open={open} onOpenChange={setOpen} title={title}>
          <div className="text-sm">
            <HintDetails hint={hint} date={date} slot={slot} nextPosition={nextPosition} />
          </div>
        </Dialog>
      )}
    </div>
  );
}

function HintDetails({
  hint,
  date,
  slot,
  nextPosition,
}: {
  hint: MealHint;
  date: string;
  slot: MealSlot;
  nextPosition: number;
}) {
  const { t } = useTranslation(['activity', 'planner']);
  const householdId = useHouseholdId();
  const add = useAddEntries();
  const toast = useToast();
  const ideas = useIdeas(hint.ideas);
  const hours = Math.floor(hint.gapMinutes / 60);
  const minutes = hint.gapMinutes % 60;
  const gap =
    hours === 0
      ? t('minutes', { count: minutes })
      : minutes === 0
        ? t('durationHours', { count: hours })
        : t('durationShort', { hours, minutes });
  const meal = t(`planner:slots.${slot}`);

  async function addRecipe(recipe: RecipeSummary) {
    try {
      await add.mutateAsync([
        {
          household_id: householdId,
          plan_date: date,
          meal_slot: slot,
          kind: 'recipe',
          recipe_id: recipe.id,
          title: recipe.title,
          servings: Number(recipe.base_servings),
          position: nextPosition,
        },
      ]);
      toast.show(t('hint.ideaAdded'));
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <p>
        {t(`hint.why.${hint.kind}`, {
          start: hint.activityStart,
          end: hint.activityEnd ?? hint.mealTime,
          meal: hint.mealTime,
          gap,
        })}
      </p>
      {hint.kind !== 'pre_light' && hint.kind !== 'pre_snack' && (
        <p>{t(`hint.focus.${hint.focus}`)}</p>
      )}
      {hint.demanding && <p>{t('hint.demanding')}</p>}
      {hint.ideas.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="font-semibold">{t('hint.ideas')}</p>
          {ideas.length === 0 ? (
            <p className="text-fg-muted">{t('hint.noIdeas')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {ideas.map((recipe) => (
                <li key={recipe.id}>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={add.isPending}
                    aria-label={t('hint.addIdea', { title: recipe.title, meal })}
                    onClick={() => void addRecipe(recipe)}
                  >
                    <Plus aria-hidden="true" />
                    <span className="truncate">{recipe.title}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-fg-muted text-xs">{t('hint.note')}</p>
    </div>
  );
}
