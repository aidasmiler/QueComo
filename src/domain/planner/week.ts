/**
 * Calendar helpers for the weekly menu (PRODUCT_SPEC §28). Pure, no I/O.
 *
 * Plan dates are calendar days ("2026-12-14"), never instants: everything here works on local
 * dates built from year/month/day, so no time zone can move a dish to another day.
 */

export const MEAL_SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export function isMealSlot(value: string): value is MealSlot {
  return (MEAL_SLOTS as readonly string[]).includes(value);
}

/** "2026-12-14" from a local Date. */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local Date at noon for a "YYYY-MM-DD" string (noon keeps DST changes away), or null. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  const match = ISO_DATE.exec(value ?? '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return toIsoDate(date) === value ? date : null;
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  if (!date) throw new Error(`Invalid date ${iso}`);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

/** Monday of the week that contains `iso` (weeks start on Monday, §28). */
export function startOfWeek(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) throw new Error(`Invalid date ${iso}`);
  const offset = (date.getDay() + 6) % 7;
  return addDays(iso, -offset);
}

/** The seven days of the week starting at `monday`. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function today(now: Date = new Date()): string {
  return toIsoDate(now);
}

/** Days between two ISO dates (b − a). */
export function daysBetween(a: string, b: string): number {
  const da = parseIsoDate(a);
  const db = parseIsoDate(b);
  if (!da || !db) throw new Error('Invalid date');
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

/**
 * Default range for a new shopping list: from today (or the Monday shown, if it is later) to the
 * end of that week, so past days are not bought again.
 */
export function defaultShoppingRange(monday: string, now: string): { from: string; to: string } {
  const sunday = addDays(monday, 6);
  const from = now > monday && now <= sunday ? now : monday;
  return { from, to: sunday };
}
