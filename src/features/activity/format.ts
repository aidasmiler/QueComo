import {
  Activity,
  Bike,
  Dumbbell,
  Footprints,
  HeartPulse,
  type LucideIcon,
  Trophy,
  Waves,
  Flower2,
} from 'lucide-react';
import type { ActivityType } from '@/domain/activity/occurrences';
import { formatTime, parseTime, WEEKDAYS } from '@/domain/activity/occurrences';
import { addDays } from '@/domain/planner/week';

export const ACTIVITY_ICONS: Record<ActivityType, LucideIcon> = {
  strength: Dumbbell,
  running: Footprints,
  cardio: HeartPulse,
  team_sport: Trophy,
  swimming: Waves,
  cycling: Bike,
  yoga_mobility: Flower2,
  other: Activity,
};

/** A Monday used to name weekdays with Intl. */
const MONDAY = '2026-12-14';

/** Short weekday names, Monday first ("lun", "mar"…). */
export function weekdayNames(locale: string, style: 'short' | 'narrow' | 'long' = 'short') {
  return WEEKDAYS.map((n) => {
    const [y, m, d] = addDays(MONDAY, n - 1)
      .split('-')
      .map(Number);
    return new Intl.DateTimeFormat(locale, { weekday: style })
      .format(new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12))
      .replace('.', '');
  });
}

/** "lun, mié" or "Todos los días" handled by the caller. */
export function formatWeekdays(days: number[], locale: string): string {
  const names = weekdayNames(locale);
  return days.map((d) => names[d - 1] ?? '').join(', ');
}

/** "HH:MM" from minutes, or the start + duration end; null-safe. */
export function timeRange(start: number | null, duration: number | null) {
  if (start === null) return null;
  return {
    start: formatTime(start),
    end: duration === null ? null : formatTime(start + duration),
  };
}

/** "18:00:00" → "18:00" for <input type="time">. */
export function toInputTime(value: string | null | undefined): string {
  const minutes = parseTime(value ?? null);
  return minutes === null ? '' : formatTime(minutes);
}
