import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  MEAL_SLOTS,
  startOfWeek,
  today,
  weekDays,
  type MealSlot,
} from '@/domain/planner/week';
import { cn } from '@/lib/utils/cn';
import { dayParts, longDay, weekRange } from './format';

/** Pick a day (week by week) and a meal. Large targets, no drag and drop (§28). */
export function SlotPicker({
  date,
  slot,
  onChange,
}: {
  date: string;
  slot: MealSlot;
  onChange: (value: { date: string; slot: MealSlot }) => void;
}) {
  const { t, i18n } = useTranslation('planner');
  const monday = startOfWeek(date);
  const days = weekDays(monday);
  const now = today();
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 flex w-full items-center justify-between gap-2 text-sm font-semibold">
          <span>{t('picker.day')}</span>
          <span className="flex items-center gap-1">
            <button
              type="button"
              className="hover:bg-surface-muted grid size-9 place-items-center rounded-full"
              aria-label={t('week.previous')}
              onClick={() => onChange({ date: addDays(date, -7), slot })}
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <span className="text-fg-muted min-w-24 text-center font-normal">
              {weekRange(monday, days[6] ?? monday, i18n.language)}
            </span>
            <button
              type="button"
              className="hover:bg-surface-muted grid size-9 place-items-center rounded-full"
              aria-label={t('week.next')}
              onClick={() => onChange({ date: addDays(date, 7), slot })}
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </span>
        </legend>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day) => {
            const parts = dayParts(day, i18n.language);
            const selected = day === date;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={selected}
                aria-label={longDay(day, i18n.language)}
                onClick={() => onChange({ date: day, slot })}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center rounded-md border text-sm',
                  selected
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-border bg-surface hover:bg-surface-muted',
                  day === now && !selected && 'border-primary',
                )}
              >
                <span className="text-xs capitalize">{parts.weekday}</span>
                <span className="font-semibold">{parts.day}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t('picker.meal')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {MEAL_SLOTS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === slot}
              onClick={() => onChange({ date, slot: value })}
              className={cn(
                'min-h-12 rounded-md border px-3 font-semibold',
                value === slot
                  ? 'border-primary bg-primary-soft text-olive-800'
                  : 'border-border bg-surface hover:bg-surface-muted',
              )}
            >
              {t(`slots.${value}`)}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** −/+ control for servings, half steps below 2 (same rule as the recipe page). */
export function ServingsStepper({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const { t, i18n } = useTranslation('planner');
  const step = (direction: 1 | -1) => {
    const size = value < 2 || (direction === -1 && value <= 2) ? 0.5 : 1;
    const next = Math.min(100, Math.max(0.5, Math.round((value + direction * size) * 2) / 2));
    onChange(next);
  };
  return (
    <div className="border-border bg-surface inline-flex items-center rounded-full border">
      <button
        type="button"
        className="hover:bg-surface-muted grid size-11 place-items-center rounded-full text-xl font-semibold disabled:opacity-40"
        aria-label={t('servings.less')}
        disabled={disabled || value <= 0.5}
        onClick={() => step(-1)}
      >
        −
      </button>
      <span className="min-w-24 text-center font-semibold" aria-live="polite">
        {t('servings.count', {
          count: value,
          value: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(value),
        })}
      </span>
      <button
        type="button"
        className="hover:bg-surface-muted grid size-11 place-items-center rounded-full text-xl font-semibold disabled:opacity-40"
        aria-label={t('servings.more')}
        disabled={disabled || value >= 100}
        onClick={() => step(1)}
      >
        +
      </button>
    </div>
  );
}
