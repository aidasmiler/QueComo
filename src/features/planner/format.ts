import { parseIsoDate } from '@/domain/planner/week';

/** "lun", "14" for the day strip. */
export function dayParts(iso: string, locale: string) {
  const date = parseIsoDate(iso) ?? new Date();
  return {
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date).replace('.', ''),
    day: new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(date),
  };
}

/** "martes, 15 de diciembre". */
export function longDay(iso: string, locale: string) {
  const date = parseIsoDate(iso) ?? new Date();
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    date,
  );
}

/** "14–20 dic" (or "28 dic – 3 ene"). */
export function weekRange(from: string, to: string, locale: string) {
  const a = parseIsoDate(from) ?? new Date();
  const b = parseIsoDate(to) ?? new Date();
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatRange(a, b);
}

/** Servings as people read them: 2, 2,5. */
export function formatServings(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
}
