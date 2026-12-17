import {
  formatTime,
  isActivityType,
  isIntensity,
  parseTime,
  type ActivityType,
  type Intensity,
  type Occurrence,
} from '@/domain/activity/occurrences';
import type { RoutineRow } from './api';
import { toInputTime } from './format';

export interface ActivityFormValues {
  type: ActivityType;
  name: string;
  weekdays: number[];
  date: string;
  variable: boolean;
  start: string;
  end: string;
  intensity: Intensity;
  notes: string;
}

/** Values ready to save: duration from start/end, name defaulting to the type. */
export interface ActivityFormResult {
  type: ActivityType;
  name: string;
  weekdays: number[];
  date: string;
  startTime: string | null;
  durationMinutes: number | null;
  intensity: Intensity;
  notes: string | null;
}

export function toResult(values: ActivityFormValues, typeLabel: string): ActivityFormResult {
  const start = values.variable ? null : parseTime(values.start);
  const end = values.variable ? null : parseTime(values.end);
  return {
    type: values.type,
    name: values.name.trim() || typeLabel,
    weekdays: values.weekdays,
    date: values.date,
    startTime: start === null ? null : values.start,
    durationMinutes: start !== null && end !== null ? end - start : null,
    intensity: values.intensity,
    notes: values.notes.trim() || null,
  };
}

export function blankValues(date: string, weekdays: number[] = []): ActivityFormValues {
  return {
    type: 'strength',
    name: '',
    weekdays,
    date,
    variable: false,
    start: '',
    end: '',
    intensity: 'moderate',
    notes: '',
  };
}

function endInput(start: string, duration: number | null): string {
  const [h, m] = start.split(':').map(Number);
  if (!start || duration === null || h === undefined || m === undefined) return '';
  return formatTime(h * 60 + m + duration);
}

export function routineValues(routine: RoutineRow, today: string): ActivityFormValues {
  const start = toInputTime(routine.start_time);
  return {
    type: isActivityType(routine.activity_type) ? routine.activity_type : 'other',
    name: routine.name,
    weekdays: routine.weekdays,
    date: today,
    variable: routine.start_time === null,
    start,
    end: endInput(start, routine.duration_minutes),
    intensity: isIntensity(routine.intensity) ? routine.intensity : 'moderate',
    notes: routine.notes ?? '',
  };
}

export function occurrenceValues(o: Occurrence): ActivityFormValues {
  const start = o.start === null ? '' : formatTime(o.start);
  return {
    type: o.type,
    name: o.name,
    weekdays: [],
    date: o.date,
    variable: o.start === null,
    start,
    end: endInput(start, o.duration),
    intensity: o.intensity,
    notes: o.notes ?? '',
  };
}
