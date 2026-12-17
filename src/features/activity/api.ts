import { addDays } from '@/domain/planner/week';
import { MAX_MOVE_DAYS, type ActivityType, type Intensity } from '@/domain/activity/occurrences';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import { unwrap } from '@/lib/supabase/errors';

type Tables = Database['public']['Tables'];
export type RoutineRow = Tables['activity_routines']['Row'];
export type OverrideRow = Tables['activity_overrides']['Row'];
export type MealTimesRow = Tables['user_meal_times']['Row'];

/** Every version of the person's routines (a few rows; expanded in src/domain/activity). */
export async function fetchRoutines(userId: string): Promise<RoutineRow[]> {
  const { data, error } = await supabase
    .from('activity_routines')
    .select('*')
    .eq('user_id', userId)
    .order('valid_from')
    .order('created_at');
  return unwrap({ data, error });
}

/**
 * One-off changes that can affect `from`–`to`: planned in the range, or replacing a session of
 * the range (a session can move up to MAX_MOVE_DAYS).
 */
export async function fetchOverrides(
  userId: string,
  from: string,
  to: string,
): Promise<OverrideRow[]> {
  const lo = addDays(from, -MAX_MOVE_DAYS);
  const hi = addDays(to, MAX_MOVE_DAYS);
  const { data, error } = await supabase
    .from('activity_overrides')
    .select('*')
    .eq('user_id', userId)
    .or(
      `and(plan_date.gte.${lo},plan_date.lte.${hi}),and(occurrence_date.gte.${lo},occurrence_date.lte.${hi})`,
    )
    .order('plan_date');
  return unwrap({ data, error });
}

export interface RoutineInput {
  name: string;
  activityType: ActivityType;
  weekdays: number[];
  startTime: string | null;
  durationMinutes: number | null;
  intensity: Intensity;
  notes: string | null;
  paused: boolean;
}

/** Creates (id null) or edits a routine; returns the id of the current version. */
export async function saveRoutine(id: string | null, today: string, input: RoutineInput) {
  const { data, error } = await supabase.rpc('save_activity_routine', {
    p_id: id,
    p_today: today,
    p_name: input.name,
    p_activity_type: input.activityType,
    p_weekdays: input.weekdays,
    p_start_time: input.startTime,
    p_duration_minutes: input.durationMinutes,
    p_intensity: input.intensity,
    p_notes: input.notes,
    p_paused: input.paused,
  });
  return unwrap({ data, error });
}

export async function endRoutine(id: string, today: string): Promise<void> {
  const { error } = await supabase.rpc('end_activity_routine', { p_id: id, p_today: today });
  unwrap({ data: null, error });
}

export interface OverrideFields {
  name?: string | null;
  activity_type?: string | null;
  start_time?: string | null;
  duration_minutes?: number | null;
  intensity?: string | null;
  notes?: string | null;
}

/**
 * Sets the one-off change of a routine session (one per session): updates the existing one or
 * inserts it. Update-then-insert because upsert would also send non-updatable columns.
 */
export async function setSessionOverride(input: {
  existingId: string | null;
  routineId: string;
  occurrenceDate: string;
  status: 'cancelled' | 'changed';
  planDate: string;
  fields: OverrideFields;
}): Promise<void> {
  const cleared: OverrideFields = {
    name: null,
    activity_type: null,
    start_time: null,
    duration_minutes: null,
    intensity: null,
    notes: null,
  };
  const values = {
    status: input.status,
    plan_date: input.status === 'cancelled' ? input.occurrenceDate : input.planDate,
    ...cleared,
    ...(input.status === 'changed' ? input.fields : {}),
  };
  if (input.existingId) {
    const { error } = await supabase
      .from('activity_overrides')
      .update(values)
      .eq('id', input.existingId);
    unwrap({ data: null, error });
    return;
  }
  const { error } = await supabase.from('activity_overrides').insert({
    ...values,
    routine_id: input.routineId,
    occurrence_date: input.occurrenceDate,
  });
  unwrap({ data: null, error });
}

export async function addExtraActivity(input: {
  planDate: string;
  name: string;
  activityType: ActivityType;
  startTime: string | null;
  durationMinutes: number | null;
  intensity: Intensity;
  notes: string | null;
}): Promise<void> {
  const { error } = await supabase.from('activity_overrides').insert({
    status: 'extra',
    plan_date: input.planDate,
    name: input.name,
    activity_type: input.activityType,
    start_time: input.startTime,
    duration_minutes: input.durationMinutes,
    intensity: input.intensity,
    notes: input.notes,
  });
  unwrap({ data: null, error });
}

export async function updateExtraActivity(
  id: string,
  fields: OverrideFields & { plan_date: string },
) {
  const { error } = await supabase.from('activity_overrides').update(fields).eq('id', id);
  unwrap({ data: null, error });
}

/** Removes a one-off change: a routine session goes back to normal, an extra disappears. */
export async function deleteOverride(id: string): Promise<void> {
  const { error } = await supabase.from('activity_overrides').delete().eq('id', id);
  unwrap({ data: null, error });
}

export async function fetchMealTimes(userId: string): Promise<MealTimesRow | null> {
  const { data, error } = await supabase
    .from('user_meal_times')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return unwrap({ data, error });
}

export type MealTimesInput = Pick<MealTimesRow, 'breakfast' | 'lunch' | 'snack' | 'dinner'>;

export async function saveMealTimes(userId: string, times: MealTimesInput): Promise<void> {
  const updated = await supabase
    .from('user_meal_times')
    .update(times)
    .eq('user_id', userId)
    .select('user_id');
  if (unwrap(updated).length > 0) return;
  const { error } = await supabase.from('user_meal_times').insert(times);
  unwrap({ data: null, error });
}
