import { AlertTriangle, ShoppingCart, StickyNote } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/shared/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import {
  daysBetween,
  defaultShoppingRange,
  isMealSlot,
  MEAL_SLOTS,
  parseIsoDate,
  startOfWeek,
  today,
} from '@/domain/planner/week';
import { SHOPPING_CATEGORIES } from '@/domain/shopping/categories';
import { entriesInRange, generateShoppingItems } from '@/domain/shopping/generate';
import { formatServings, longDay, weekRange } from '@/features/planner/format';
import { useMealPlanRange } from '@/features/planner/hooks';
import { errorMessage } from '@/lib/supabase/errors';
import type { ShoppingList } from './api';
import { formatAmount } from './format';
import { useCreateList, useRecipesForShopping, useShoppingLists, useSyncList } from './hooks';

const MAX_DAYS = 62;

/**
 * Generate (or update) a list from the menu (§10, §29): choose the dates, untick dishes you
 * will not buy for, check the preview and confirm. Running it again never duplicates items and
 * never drops what you added, corrected or already bought.
 */
export function GenerateShoppingPage() {
  const [params] = useSearchParams();
  const lists = useShoppingLists();
  if (lists.isPending) return <Skeleton className="h-64" />;
  const listId = params.get('list');
  const list = lists.data?.find((l) => l.id === listId) ?? null;
  const requestedFrom = params.get('from');
  return (
    <GenerateForm
      key={list?.id ?? 'new'}
      list={list}
      week={requestedFrom && parseIsoDate(requestedFrom) ? requestedFrom : today()}
    />
  );
}

function GenerateForm({ list, week }: { list: ShoppingList | null; week: string }) {
  const { t, i18n } = useTranslation(['shopping', 'common', 'planner']);
  const navigate = useNavigate();
  const toast = useToast();
  const createList = useCreateList();
  const sync = useSyncList();

  const fallback = defaultShoppingRange(startOfWeek(week), today());
  const [from, setFrom] = useState(list?.date_from ?? fallback.from);
  const [to, setTo] = useState(list?.date_to ?? fallback.to);
  const [excluded, setExcluded] = useState<Set<string>>(
    () => new Set(list?.excluded_entry_ids ?? []),
  );

  const validRange =
    Boolean(parseIsoDate(from) && parseIsoDate(to)) &&
    to >= from &&
    daysBetween(from, to) <= MAX_DAYS;
  const plan = useMealPlanRange(from, to, validRange);
  const entries = useMemo(() => plan.data ?? [], [plan.data]);
  const recipeIds = entries.map((e) => e.recipe_id).filter((id): id is string => Boolean(id));
  const recipes = useRecipesForShopping(recipeIds);

  const result = useMemo(() => {
    const map = new Map((recipes.data ?? []).map((r) => [r.id, r]));
    return generateShoppingItems(entriesInRange(entries, from, to, excluded), map);
  }, [entries, recipes.data, from, to, excluded]);

  const byDay = useMemo(() => {
    const days = new Map<string, typeof entries>();
    for (const entry of entries)
      days.set(entry.plan_date, [...(days.get(entry.plan_date) ?? []), entry]);
    for (const list of days.values()) {
      list.sort(
        (a, b) =>
          MEAL_SLOTS.indexOf(isMealSlot(a.meal_slot) ? a.meal_slot : 'dinner') -
          MEAL_SLOTS.indexOf(isMealSlot(b.meal_slot) ? b.meal_slot : 'dinner'),
      );
    }
    return [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [entries]);

  const loading = plan.isPending || recipes.isPending;
  const selectedRecipes = entries.filter((e) => e.kind === 'recipe' && !excluded.has(e.id)).length;

  async function confirm() {
    try {
      const target =
        list ??
        (await createList.mutateAsync(
          t('rangeTitle', { range: weekRange(from, to, i18n.language) }),
        ));
      // Exclusions are remembered only for dishes inside the range.
      const relevant = [...excluded].filter((id) => entries.some((e) => e.id === id));
      const summary = await sync.mutateAsync({
        listId: target.id,
        from,
        to,
        excluded: relevant,
        items: result.items,
      });
      toast.show(
        list
          ? t('generate.updated', { added: summary.added, updated: summary.updated })
          : t('generate.created', { count: summary.added }),
      );
      void navigate(`/shopping?list=${target.id}`);
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader
        title={list ? t('generate.updateTitle') : t('generate.title')}
        subtitle={list ? list.title : t('generate.subtitle')}
        backTo={list ? `/shopping?list=${list.id}` : '/shopping'}
      />

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('generate.from')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('generate.to')}>
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      {!validRange && <Alert tone="warning">{t('generate.badRange', { days: MAX_DAYS })}</Alert>}
      {plan.isError && <Alert tone="error">{errorMessage(plan.error)}</Alert>}

      <section aria-labelledby="dishes-title" className="flex flex-col gap-3">
        <h2 id="dishes-title" className="text-xl">
          {t('generate.dishes')}
        </h2>
        {validRange && loading ? (
          <Skeleton className="h-32" />
        ) : byDay.length === 0 ? (
          <div className="border-border flex flex-col items-start gap-3 rounded-lg border border-dashed p-4">
            <p className="text-fg-muted">{t('generate.noDishes')}</p>
            <Button asChild variant="outline" size="sm">
              <Link to={`/planner?day=${from}`}>{t('generate.goToMenu')}</Link>
            </Button>
          </div>
        ) : (
          byDay.map(([day, dayEntries]) => (
            <fieldset key={day} className="bg-surface border-border/70 rounded-lg border p-3">
              <legend className="px-1 text-sm font-semibold first-letter:uppercase">
                {longDay(day, i18n.language)}
              </legend>
              <ul className="flex flex-col">
                {dayEntries.map((entry) => {
                  const isText = entry.kind !== 'recipe';
                  const checked = !isText && !excluded.has(entry.id);
                  return (
                    <li key={entry.id}>
                      <label className="flex min-h-12 items-center gap-3">
                        <input
                          type="checkbox"
                          className="accent-primary size-5 shrink-0"
                          checked={checked}
                          disabled={isText}
                          onChange={() =>
                            setExcluded((current) => {
                              const next = new Set(current);
                              if (next.has(entry.id)) next.delete(entry.id);
                              else next.add(entry.id);
                              return next;
                            })
                          }
                        />
                        <span className="min-w-0 flex-1">
                          <span className={isText ? 'text-fg-muted' : 'font-semibold'}>
                            {isText && (
                              <StickyNote aria-hidden="true" className="mr-1 inline size-4" />
                            )}
                            {entry.title}
                          </span>
                          <span className="text-fg-muted block text-sm">
                            {isMealSlot(entry.meal_slot)
                              ? t(`planner:slots.${entry.meal_slot}`)
                              : entry.meal_slot}
                            {entry.servings !== null &&
                              ` · ${t('planner:servings.count', {
                                count: Number(entry.servings),
                                value: formatServings(Number(entry.servings), i18n.language),
                              })}`}
                            {isText && ` · ${t('generate.textNothing')}`}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))
        )}
      </section>

      {result.missingRecipes.length > 0 && (
        <Alert tone="warning">
          {t('generate.missingRecipes', {
            titles: result.missingRecipes.map((e) => e.title).join(', '),
          })}
        </Alert>
      )}

      {result.items.length > 0 && (
        <section aria-labelledby="preview-title" className="flex flex-col gap-3">
          <h2 id="preview-title" className="text-xl">
            {t('generate.preview', { count: result.items.length })}
          </h2>
          {result.skippedOptional > 0 && (
            <p className="text-fg-muted text-sm">
              {t('generate.optionalSkipped', { count: result.skippedOptional })}
            </p>
          )}
          <div className="bg-surface border-border/70 flex flex-col gap-4 rounded-lg border p-4">
            {SHOPPING_CATEGORIES.map((category) => {
              const items = result.items.filter((item) => item.category === category);
              if (items.length === 0) return null;
              return (
                <div key={category}>
                  <h3 className="text-fg-muted mb-1 text-xs font-semibold tracking-wide uppercase">
                    {t(`categories.${category}`)}
                  </h3>
                  <ul className="flex flex-col gap-0.5">
                    {items.map((item) => (
                      <li key={item.merge_key} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">{item.name}</span>
                        <span className="text-fg-muted shrink-0">
                          {formatAmount(item.quantity, item.unit, i18n.language) ??
                            t('generate.noAmount')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          {list && <p className="text-fg-muted text-sm">{t('generate.keepsYourChanges')}</p>}
        </section>
      )}

      {validRange && !loading && selectedRecipes > 0 && result.items.length === 0 && (
        <Alert tone="info">
          <AlertTriangle aria-hidden="true" className="mr-1 inline size-4" />
          {t('generate.nothingToBuy')}
        </Alert>
      )}

      <div className="bg-bg/95 border-border/60 pb-safe fixed inset-x-0 bottom-16 z-30 border-t px-4 py-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto max-w-5xl">
          <Button
            block
            size="lg"
            loading={sync.isPending || createList.isPending}
            disabled={!validRange || loading || (result.items.length === 0 && !list)}
            onClick={() => void confirm()}
          >
            <ShoppingCart aria-hidden="true" />
            {list
              ? t('generate.confirmUpdate', { count: result.items.length })
              : t('generate.confirm', { count: result.items.length })}
          </Button>
        </div>
      </div>
    </div>
  );
}
