import { Plus, Search, StickyNote } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import type { MealSlot } from '@/domain/planner/week';
import { normaliseName } from '@/domain/shopping/names';
import { useRecipes } from '@/features/recipes/hooks';
import { RecipePhoto } from '@/features/recipes/recipe-photo';
import { errorMessage } from '@/lib/supabase/errors';
import { useAddEntries, useDeleteEntries, useHouseholdId } from './hooks';
import { formatServings, longDay } from './format';

/**
 * Add a dish to one meal in as few taps as possible: tap a recipe (added with its usual
 * servings) or type anything and add it as free text. Servings can be changed afterwards.
 */
export function AddEntryDialog({
  target,
  onOpenChange,
  recentRecipeIds,
  nextPosition,
}: {
  target: { date: string; slot: MealSlot } | null;
  onOpenChange: (open: boolean) => void;
  /** Recipes already on this week's menu, shown first ("lo de siempre"). */
  recentRecipeIds: string[];
  nextPosition: number;
}) {
  const { t, i18n } = useTranslation('planner');
  const householdId = useHouseholdId();
  const recipes = useRecipes();
  const add = useAddEntries();
  const remove = useDeleteEntries();
  const toast = useToast();
  const [query, setQuery] = useState('');

  const options = useMemo(() => {
    const active = (recipes.data ?? []).filter((r) => !r.archived_at);
    const q = normaliseName(query);
    const matching = q
      ? active.filter((r) => normaliseName(r.title).includes(q))
      : [...active].sort((a, b) => {
          const ra = recentRecipeIds.indexOf(a.id);
          const rb = recentRecipeIds.indexOf(b.id);
          if (ra !== rb) return (ra === -1 ? 999 : ra) - (rb === -1 ? 999 : rb);
          return b.updated_at.localeCompare(a.updated_at);
        });
    return matching.slice(0, 40);
  }, [recipes.data, query, recentRecipeIds]);

  if (!target) return null;
  const close = () => {
    setQuery('');
    onOpenChange(false);
  };

  async function addEntry(entry: {
    kind: 'recipe' | 'text';
    recipe_id?: string;
    title: string;
    servings?: number;
  }) {
    if (!target) return;
    try {
      const [created] = await add.mutateAsync([
        {
          household_id: householdId,
          plan_date: target.date,
          meal_slot: target.slot,
          position: nextPosition,
          ...entry,
        },
      ]);
      close();
      toast.show(t('add.added', { title: entry.title }), 'success', {
        action: created
          ? { label: t('undo'), onClick: () => void remove.mutateAsync([created.id]) }
          : undefined,
      });
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  const text = query.trim();
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : close())}
      title={t('add.title', { meal: t(`slots.${target.slot}`) })}
      description={longDay(target.date, i18n.language)}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const exact = options.find((r) => normaliseName(r.title) === normaliseName(text));
          if (exact) {
            void addEntry({
              kind: 'recipe',
              recipe_id: exact.id,
              title: exact.title,
              servings: Number(exact.base_servings),
            });
          } else if (text) {
            void addEntry({ kind: 'text', title: text.slice(0, 120) });
          }
        }}
      >
        <div className="relative">
          <Search
            aria-hidden="true"
            className="text-fg-muted pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('add.placeholder')}
            aria-label={t('add.placeholder')}
            className="pl-12"
            enterKeyHint="done"
            maxLength={120}
          />
        </div>

        {text && (
          <button
            type="submit"
            disabled={add.isPending}
            className="border-primary bg-primary-soft flex min-h-14 items-center gap-3 rounded-md border border-dashed px-4 text-left font-semibold text-olive-800"
          >
            <StickyNote aria-hidden="true" className="size-5 shrink-0" />
            <span className="min-w-0 break-words">{t('add.asText', { text })}</span>
          </button>
        )}

        <div>
          <h3 className="text-fg-muted mb-2 text-sm font-semibold">
            {query ? t('add.matching') : t('add.yourRecipes')}
          </h3>
          {recipes.isPending ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : options.length === 0 ? (
            <p className="text-fg-muted text-sm">
              {query ? t('add.noMatch') : t('add.noRecipes')}{' '}
              {!query && (
                <Link to="/recipes/new" className="text-primary font-semibold underline">
                  {t('add.createRecipe')}
                </Link>
              )}
            </p>
          ) : (
            <ul className="flex flex-col gap-1" aria-label={t('add.yourRecipes')}>
              {options.map((recipe) => (
                <li key={recipe.id}>
                  <button
                    type="button"
                    disabled={add.isPending}
                    onClick={() =>
                      void addEntry({
                        kind: 'recipe',
                        recipe_id: recipe.id,
                        title: recipe.title,
                        servings: Number(recipe.base_servings),
                      })
                    }
                    className="hover:bg-surface-muted flex min-h-16 w-full items-center gap-3 rounded-md px-2 text-left"
                  >
                    <RecipePhoto
                      path={recipe.photo_path}
                      url={recipe.photo_url}
                      alt=""
                      className="size-12 shrink-0 rounded-md"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-semibold">{recipe.title}</span>
                      <span className="text-fg-muted text-sm">
                        {t('servings.count', {
                          count: Number(recipe.base_servings),
                          value: formatServings(Number(recipe.base_servings), i18n.language),
                        })}
                      </span>
                    </span>
                    <Plus aria-hidden="true" className="text-primary size-5 shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </form>
    </Dialog>
  );
}
