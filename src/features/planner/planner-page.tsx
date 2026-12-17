import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  ShoppingCart,
  StickyNote,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { hintsForSlot, type DayGuidance } from '@/domain/activity/guidance';
import { activeOccurrences } from '@/domain/activity/occurrences';
import {
  addDays,
  isMealSlot,
  MEAL_SLOTS,
  parseIsoDate,
  startOfWeek,
  today,
  weekDays,
  type MealSlot,
} from '@/domain/planner/week';
import { DayActivity } from '@/features/activity/day-activity';
import { useWeekActivity } from '@/features/activity/hooks';
import { MealHints } from '@/features/activity/meal-hint';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import type { MealPlanEntry } from './api';
import { AddEntryDialog } from './add-entry-dialog';
import { EntrySheet } from './entry-sheet';
import { dayParts, formatServings, longDay, weekRange } from './format';
import { useWeekPlan } from './hooks';

type Grouped = Map<string, Map<MealSlot, MealPlanEntry[]>>;

function group(entries: MealPlanEntry[]): Grouped {
  const byDay: Grouped = new Map();
  for (const entry of entries) {
    if (!isMealSlot(entry.meal_slot)) continue;
    const day = byDay.get(entry.plan_date) ?? new Map<MealSlot, MealPlanEntry[]>();
    const list = day.get(entry.meal_slot) ?? [];
    list.push(entry);
    day.set(entry.meal_slot, list);
    byDay.set(entry.plan_date, day);
  }
  return byDay;
}

/** Weekly menu (§28): day by day on phones, a week grid on wide screens. */
export function PlannerPage() {
  const { t, i18n } = useTranslation(['planner', 'activity']);
  const [params, setParams] = useSearchParams();
  const now = today();
  const requested = params.get('day');
  const selectedDay = requested && parseIsoDate(requested) ? requested : now;
  const monday = startOfWeek(selectedDay);
  const days = weekDays(monday);
  const sunday = days[6] ?? monday;
  const plan = useWeekPlan(monday);
  // The person's own training (never shared with the household) and meal guidance (§114).
  const activity = useWeekActivity(monday);
  const [adding, setAdding] = useState<{ date: string; slot: MealSlot } | null>(null);
  const [selected, setSelected] = useState<MealPlanEntry | null>(null);

  const grouped = useMemo(() => group(plan.data ?? []), [plan.data]);
  const recentRecipeIds = useMemo(
    () => [
      ...new Set((plan.data ?? []).map((e) => e.recipe_id).filter((id): id is string => !!id)),
    ],
    [plan.data],
  );
  const isCurrentWeek = monday === startOfWeek(now);
  const weekIsEmpty = plan.isSuccess && plan.data.length === 0;

  const goTo = (day: string) => setParams({ day }, { replace: true });
  const nextPosition = (date: string, slot: MealSlot) => grouped.get(date)?.get(slot)?.length ?? 0;
  const live = selected ? (plan.data?.find((e) => e.id === selected.id) ?? null) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>
          <p className="text-fg-muted mt-1">{t('subtitle')}</p>
        </div>
        <Button asChild variant="secondary">
          <Link to={`/shopping/generate?from=${monday}&to=${sunday}`}>
            <ShoppingCart aria-hidden="true" />
            {t('makeShopping')}
          </Link>
        </Button>
      </div>

      <nav
        aria-label={t('week.label')}
        className="bg-surface border-border/70 flex items-center justify-between gap-2 rounded-full border p-1"
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('week.previous')}
          onClick={() => goTo(addDays(selectedDay, -7))}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{weekRange(monday, sunday, i18n.language)}</span>
          {!isCurrentWeek && (
            <Button size="sm" variant="outline" onClick={() => goTo(now)}>
              {t('week.today')}
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('week.next')}
          onClick={() => goTo(addDays(selectedDay, 7))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>

      {plan.isError && (
        <Alert tone="error">
          {t('loadError')} {errorMessage(plan.error)}
        </Alert>
      )}

      {weekIsEmpty && (
        <div className="bg-primary-soft flex items-start gap-3 rounded-lg p-4 text-olive-800">
          <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p>{t('emptyWeek')}</p>
        </div>
      )}

      {/* Phones and tablets: a day strip and one day at a time. */}
      <div className="flex flex-col gap-4 xl:hidden">
        <div className="grid grid-cols-7 gap-1" role="tablist" aria-label={t('week.days')}>
          {days.map((day) => {
            const parts = dayParts(day, i18n.language);
            const count = [...(grouped.get(day)?.values() ?? [])].reduce((n, l) => n + l.length, 0);
            const trains = activeOccurrences(activity.byDay.get(day) ?? []).length > 0;
            const active = day === selectedDay;
            return (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${longDay(day, i18n.language)}${count ? ` · ${t('dishes', { count })}` : ''}${trains ? ` · ${t('activity:planner.rowLabel')}` : ''}`}
                onClick={() => goTo(day)}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-md border',
                  active
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border/70 bg-surface hover:bg-surface-muted',
                  day === now && !active && 'border-primary',
                )}
              >
                <span className="text-xs capitalize">{parts.weekday}</span>
                <span className="text-lg leading-none font-semibold">{parts.day}</span>
                <span aria-hidden="true" className="flex h-3 items-center gap-0.5">
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      count ? (active ? 'bg-primary-fg' : 'bg-primary') : 'bg-transparent',
                    )}
                  />
                  {trains && (
                    <Activity
                      className={cn('size-3', active ? 'text-primary-fg' : 'text-accent-strong')}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <section aria-labelledby="day-title" className="flex flex-col gap-3">
          <h2 id="day-title" className="text-2xl first-letter:uppercase">
            {longDay(selectedDay, i18n.language)}
            {selectedDay === now && (
              <span className="text-primary ml-2 text-base font-semibold">{t('today')}</span>
            )}
          </h2>
          <DayActivity date={selectedDay} activity={activity} />
          {plan.isPending ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : (
            MEAL_SLOTS.map((slot) => (
              <MealCard
                key={slot}
                slot={slot}
                date={selectedDay}
                entries={grouped.get(selectedDay)?.get(slot) ?? []}
                guidance={activity.guidance.get(selectedDay)}
                nextPosition={nextPosition(selectedDay, slot)}
                onAdd={() => setAdding({ date: selectedDay, slot })}
                onOpen={setSelected}
              />
            ))
          )}
        </section>
      </div>

      {/* Wide screens: the whole week at a glance. */}
      <div className="hidden xl:block">
        <div className="grid grid-cols-[6.5rem_repeat(7,minmax(0,1fr))] gap-1.5">
          <div />
          {days.map((day) => {
            const parts = dayParts(day, i18n.language);
            return (
              <div
                key={day}
                className={cn(
                  'rounded-md px-2 py-1 text-center',
                  day === now && 'bg-primary text-primary-fg',
                )}
              >
                <span className="block text-xs capitalize">{parts.weekday}</span>
                <span className="font-semibold">{parts.day}</span>
              </div>
            );
          })}
          {activity.enabled && (
            <>
              <div className="text-fg-muted pt-2 text-sm font-semibold">
                {t('activity:planner.rowLabel')}
              </div>
              {days.map((day) => (
                <div key={day} className="bg-accent-soft/40 flex flex-col gap-1 rounded-md p-1">
                  <DayActivity date={day} activity={activity} compact />
                </div>
              ))}
            </>
          )}
          {MEAL_SLOTS.map((slot) => (
            <WeekRow
              key={slot}
              slot={slot}
              days={days}
              grouped={grouped}
              guidance={activity.guidance}
              nextPosition={nextPosition}
              loading={plan.isPending}
              onAdd={(date) => setAdding({ date, slot })}
              onOpen={setSelected}
            />
          ))}
        </div>
      </div>

      <AddEntryDialog
        target={adding}
        onOpenChange={(open) => !open && setAdding(null)}
        recentRecipeIds={recentRecipeIds}
        nextPosition={adding ? nextPosition(adding.date, adding.slot) : 0}
      />
      <EntrySheet entry={live} onClose={() => setSelected(null)} />
    </div>
  );
}

function EntryButton({
  entry,
  onOpen,
  compact = false,
}: {
  entry: MealPlanEntry;
  onOpen: (entry: MealPlanEntry) => void;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation('planner');
  return (
    <button
      type="button"
      onClick={() => onOpen(entry)}
      className={cn(
        'bg-surface border-border/70 hover:border-primary flex w-full items-start gap-2 rounded-md border text-left transition-colors',
        compact ? 'min-h-11 px-2 py-1.5 text-sm' : 'min-h-14 px-3 py-2',
      )}
    >
      {entry.kind === 'text' && (
        <StickyNote aria-hidden="true" className="text-fg-muted mt-0.5 size-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1">
        <span className={cn('block font-semibold break-words', compact && 'line-clamp-3')}>
          {entry.title}
        </span>
        {entry.servings !== null && (
          <span className="text-fg-muted text-sm">
            {t('servings.count', {
              count: Number(entry.servings),
              value: formatServings(Number(entry.servings), i18n.language),
            })}
          </span>
        )}
      </span>
    </button>
  );
}

function MealCard({
  slot,
  date,
  entries,
  guidance,
  nextPosition,
  onAdd,
  onOpen,
}: {
  slot: MealSlot;
  date: string;
  entries: MealPlanEntry[];
  guidance: DayGuidance | undefined;
  nextPosition: number;
  onAdd: () => void;
  onOpen: (entry: MealPlanEntry) => void;
}) {
  const { t } = useTranslation('planner');
  return (
    <div className="bg-surface-muted/60 rounded-lg p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-fg-muted text-sm font-semibold tracking-wide uppercase">
          {t(`slots.${slot}`)}
        </h3>
        <Button
          size="sm"
          variant="ghost"
          onClick={onAdd}
          aria-label={t('add.to', { meal: t(`slots.${slot}`) })}
        >
          <Plus aria-hidden="true" />
          {t('add.short')}
        </Button>
      </div>
      {guidance && (
        <div className="mb-2">
          <MealHints
            hints={hintsForSlot(guidance, slot)}
            date={date}
            slot={slot}
            nextPosition={nextPosition}
          />
        </div>
      )}
      {entries.length === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="border-border text-fg-muted hover:bg-surface flex min-h-12 w-full items-center justify-center rounded-md border border-dashed text-sm"
        >
          {t('nothingPlanned')}
        </button>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => (
            <li key={entry.id}>
              <EntryButton entry={entry} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WeekRow({
  slot,
  days,
  grouped,
  guidance,
  nextPosition,
  loading,
  onAdd,
  onOpen,
}: {
  slot: MealSlot;
  days: string[];
  grouped: Grouped;
  guidance: Map<string, DayGuidance>;
  nextPosition: (date: string, slot: MealSlot) => number;
  loading: boolean;
  onAdd: (date: string) => void;
  onOpen: (entry: MealPlanEntry) => void;
}) {
  const { t, i18n } = useTranslation('planner');
  return (
    <>
      <div className="text-fg-muted pt-2 text-sm font-semibold">{t(`slots.${slot}`)}</div>
      {days.map((day) => {
        const entries = grouped.get(day)?.get(slot) ?? [];
        return (
          <div
            key={day}
            className="bg-surface-muted/60 flex min-h-24 flex-col gap-1 rounded-md p-1"
          >
            {guidance.get(day) && (
              <MealHints
                hints={hintsForSlot(guidance.get(day) as DayGuidance, slot)}
                date={day}
                slot={slot}
                nextPosition={nextPosition(day, slot)}
                compact
              />
            )}
            {loading ? (
              <Skeleton className="h-10" />
            ) : (
              entries.map((entry) => (
                <EntryButton key={entry.id} entry={entry} onOpen={onOpen} compact />
              ))
            )}
            <button
              type="button"
              onClick={() => onAdd(day)}
              aria-label={`${t('add.to', { meal: t(`slots.${slot}`) })} · ${longDay(day, i18n.language)}`}
              className="text-fg-muted hover:bg-surface hover:text-primary mt-auto grid min-h-9 place-items-center rounded-md"
            >
              <Plus aria-hidden="true" className="size-4" />
            </button>
          </div>
        );
      })}
    </>
  );
}
