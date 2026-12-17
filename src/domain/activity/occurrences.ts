/**
 * Personal activity routine (PRODUCT_SPEC §114, ADR 0017). Pure, no I/O.
 *
 * A routine is stored once (weekdays + time) and expanded here for the dates on screen; one-off
 * changes (overrides) are applied on top. Rules:
 * - a routine version only has sessions between valid_from and valid_to, and none from
 *   paused_from on;
 * - at most one override per session: cancelled (kept, marked, never used for meal guidance),
 *   changed (other values and/or another date; null fields inherit the routine);
 * - a moved session exists only on its new date, so it is never counted twice;
 * - extra overrides are one-off activities without routine.
 */
import { addDays, parseIsoDate } from '@/domain/planner/week';

export const ACTIVITY_TYPES = [
  'strength',
  'running',
  'cardio',
  'team_sport',
  'swimming',
  'cycling',
  'yoga_mobility',
  'other',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const INTENSITIES = ['low', 'moderate', 'high'] as const;
export type Intensity = (typeof INTENSITIES)[number];

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface RoutineVersion {
  id: string;
  name: string;
  activity_type: string;
  weekdays: number[];
  /** "HH:MM" or "HH:MM:SS"; null = the time varies. */
  start_time: string | null;
  duration_minutes: number | null;
  intensity: string;
  notes: string | null;
  valid_from: string;
  valid_to: string | null;
  paused_from: string | null;
}

export interface ActivityOverride {
  id: string;
  status: string;
  routine_id: string | null;
  occurrence_date: string | null;
  plan_date: string;
  name: string | null;
  activity_type: string | null;
  start_time: string | null;
  duration_minutes: number | null;
  intensity: string | null;
  notes: string | null;
}

export type OccurrenceStatus = 'planned' | 'changed' | 'cancelled' | 'extra';

export interface Occurrence {
  /** Stable key: `r:<routineId>:<originalDate>` or `x:<overrideId>`. */
  key: string;
  date: string;
  status: OccurrenceStatus;
  routineId: string | null;
  overrideId: string | null;
  /** Date the routine session was originally on (null for extras). */
  originalDate: string | null;
  /** True when a changed session now happens on another day. */
  moved: boolean;
  name: string;
  type: ActivityType;
  /** Minutes since midnight, or null when the time varies. */
  start: number | null;
  duration: number | null;
  intensity: Intensity;
  notes: string | null;
}

export function isActivityType(value: string | null | undefined): value is ActivityType {
  return (ACTIVITY_TYPES as readonly string[]).includes(value ?? '');
}

export function isIntensity(value: string | null | undefined): value is Intensity {
  return (INTENSITIES as readonly string[]).includes(value ?? '');
}

const TIME = /^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;

/** "18:30" / "18:30:00" → 1110. Null for null or malformed input. */
export function parseTime(value: string | null | undefined): number | null {
  const match = TIME.exec(value ?? '');
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** 1110 → "18:30". Values past midnight wrap ("00:15"). */
export function formatTime(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function isoWeekday(iso: string): Weekday {
  const date = parseIsoDate(iso);
  if (!date) throw new Error(`Invalid date ${iso}`);
  return (((date.getDay() + 6) % 7) + 1) as Weekday;
}

/** End of an activity in minutes since midnight, or null if start or duration are unknown. */
export function endOf(occurrence: Pick<Occurrence, 'start' | 'duration'>): number | null {
  if (occurrence.start === null || occurrence.duration === null) return null;
  return occurrence.start + occurrence.duration;
}

/** Whether a routine version has a (not paused) session on `iso`. */
export function routineOccursOn(routine: RoutineVersion, iso: string): boolean {
  if (iso < routine.valid_from) return false;
  if (routine.valid_to !== null && iso > routine.valid_to) return false;
  if (routine.paused_from !== null && iso >= routine.paused_from) return false;
  return routine.weekdays.includes(isoWeekday(iso));
}

/** Whether a routine version is the current one (not ended before `today`). */
export function isCurrentRoutine(routine: RoutineVersion, today: string): boolean {
  return routine.valid_to === null || routine.valid_to >= today;
}

function fromRoutine(routine: RoutineVersion, date: string): Occurrence {
  return {
    key: `r:${routine.id}:${date}`,
    date,
    status: 'planned',
    routineId: routine.id,
    overrideId: null,
    originalDate: date,
    moved: false,
    name: routine.name,
    type: isActivityType(routine.activity_type) ? routine.activity_type : 'other',
    start: parseTime(routine.start_time),
    duration: routine.duration_minutes,
    intensity: isIntensity(routine.intensity) ? routine.intensity : 'moderate',
    notes: routine.notes,
  };
}

function applyOverride(base: Occurrence, override: ActivityOverride): Occurrence {
  if (override.status === 'cancelled') {
    return { ...base, status: 'cancelled', overrideId: override.id };
  }
  return {
    ...base,
    status: 'changed',
    overrideId: override.id,
    date: override.plan_date,
    moved: override.plan_date !== base.originalDate,
    name: override.name ?? base.name,
    type: isActivityType(override.activity_type) ? override.activity_type : base.type,
    start: override.start_time !== null ? parseTime(override.start_time) : base.start,
    duration: override.duration_minutes ?? base.duration,
    intensity: isIntensity(override.intensity) ? override.intensity : base.intensity,
    notes: override.notes ?? base.notes,
  };
}

function fromExtra(override: ActivityOverride): Occurrence {
  return {
    key: `x:${override.id}`,
    date: override.plan_date,
    status: 'extra',
    routineId: null,
    overrideId: override.id,
    originalDate: null,
    moved: false,
    name: override.name ?? '',
    type: isActivityType(override.activity_type) ? override.activity_type : 'other',
    start: parseTime(override.start_time),
    duration: override.duration_minutes,
    intensity: isIntensity(override.intensity) ? override.intensity : 'moderate',
    notes: override.notes,
  };
}

/** Max days a changed session can move (the database enforces the same limit). */
export const MAX_MOVE_DAYS = 7;

/**
 * Every activity between `from` and `to` (inclusive), cancelled ones included (marked), sorted
 * by date and time (untimed last). Pass overrides whose plan or original date falls within
 * MAX_MOVE_DAYS of the range so moved sessions are found.
 */
export function resolveOccurrences(
  routines: readonly RoutineVersion[],
  overrides: readonly ActivityOverride[],
  from: string,
  to: string,
): Occurrence[] {
  const byOccurrence = new Map<string, ActivityOverride>();
  const result: Occurrence[] = [];
  for (const override of overrides) {
    if (override.routine_id && override.occurrence_date) {
      byOccurrence.set(`${override.routine_id}:${override.occurrence_date}`, override);
    } else if (
      override.status === 'extra' &&
      override.plan_date >= from &&
      override.plan_date <= to
    ) {
      result.push(fromExtra(override));
    }
  }
  const scanFrom = addDays(from, -MAX_MOVE_DAYS);
  const scanTo = addDays(to, MAX_MOVE_DAYS);
  for (const routine of routines) {
    for (let day = scanFrom; day <= scanTo; day = addDays(day, 1)) {
      if (!routineOccursOn(routine, day)) continue;
      const base = fromRoutine(routine, day);
      const override = byOccurrence.get(`${routine.id}:${day}`);
      const occurrence = override ? applyOverride(base, override) : base;
      if (occurrence.date >= from && occurrence.date <= to) result.push(occurrence);
    }
  }
  return result.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.start ?? 10_000) - (b.start ?? 10_000) ||
      a.name.localeCompare(b.name),
  );
}

/** Activities that really happen (cancelled ones never condition the menu). */
export function activeOccurrences(occurrences: readonly Occurrence[]): Occurrence[] {
  return occurrences.filter((o) => o.status !== 'cancelled');
}
