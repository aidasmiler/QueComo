import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { dayGuidance, mealTimesFrom, type DayGuidance } from '@/domain/activity/guidance';
import {
  isCurrentRoutine,
  resolveOccurrences,
  type Occurrence,
} from '@/domain/activity/occurrences';
import { addDays, today as todayIso, weekDays } from '@/domain/planner/week';
import { useCurrentUser } from '@/features/auth/auth-context';
import { useRealtimeInvalidate } from '@/hooks/use-realtime-invalidate';
import { queryKeys } from '@/lib/query/keys';
import * as api from './api';

/** Keeps the person's activity data live across their own devices (never other people's). */
export function useActivityRealtime(userId: string) {
  useRealtimeInvalidate(
    'activity',
    ['activity_routines', 'activity_overrides', 'user_meal_times'],
    userId,
    [queryKeys.activityAll(userId)],
    'user_id',
  );
}

/** Routine versions. Realtime is subscribed once per screen (useWeekActivity, the profile page). */
export function useRoutines() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: queryKeys.activityRoutines(user.id),
    queryFn: () => api.fetchRoutines(user.id),
  });
}

/** Current routines (not ended), for the profile list. */
export function useCurrentRoutines() {
  const routines = useRoutines();
  const now = todayIso();
  const current = useMemo(
    () => (routines.data ?? []).filter((r) => isCurrentRoutine(r, now)),
    [routines.data, now],
  );
  return { ...routines, current };
}

export function useMealTimes() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: queryKeys.mealTimes(user.id),
    queryFn: () => api.fetchMealTimes(user.id),
  });
}

export interface WeekActivity {
  /** All activities of the week, cancelled ones included (marked). */
  occurrences: Occurrence[];
  byDay: Map<string, Occurrence[]>;
  guidance: Map<string, DayGuidance>;
  /** The person uses the feature (has or had a routine, or one-off activities this week). */
  enabled: boolean;
  isPending: boolean;
  isError: boolean;
  error: unknown;
}

/** The person's activity for the week that starts on `monday`, with meal guidance per day. */
export function useWeekActivity(monday: string): WeekActivity {
  const user = useCurrentUser();
  const sunday = addDays(monday, 6);
  useActivityRealtime(user.id);
  const routines = useRoutines();
  const mealTimes = useMealTimes();
  const overrides = useQuery({
    queryKey: queryKeys.activityOverrides(user.id, monday, sunday),
    queryFn: () => api.fetchOverrides(user.id, monday, sunday),
  });

  return useMemo(() => {
    const occurrences = resolveOccurrences(
      routines.data ?? [],
      overrides.data ?? [],
      monday,
      sunday,
    );
    const times = mealTimesFrom(mealTimes.data);
    const enabled = (routines.data?.length ?? 0) > 0 || occurrences.length > 0;
    const byDay = new Map<string, Occurrence[]>();
    const guidance = new Map<string, DayGuidance>();
    for (const day of weekDays(monday)) {
      const list = occurrences.filter((o) => o.date === day);
      byDay.set(day, list);
      guidance.set(day, dayGuidance(day, list, times, enabled));
    }
    return {
      occurrences,
      byDay,
      guidance,
      enabled,
      isPending: routines.isPending || overrides.isPending,
      isError: routines.isError || overrides.isError,
      error: routines.error ?? overrides.error,
    };
  }, [routines, overrides, mealTimes.data, monday, sunday]);
}

function useInvalidateActivity() {
  const qc = useQueryClient();
  const user = useCurrentUser();
  return () => qc.invalidateQueries({ queryKey: queryKeys.activityAll(user.id) });
}

export function useSaveRoutine() {
  const invalidate = useInvalidateActivity();
  return useMutation({
    mutationFn: (input: { id: string | null; values: api.RoutineInput }) =>
      api.saveRoutine(input.id, todayIso(), input.values),
    onSettled: invalidate,
  });
}

export function useEndRoutine() {
  const invalidate = useInvalidateActivity();
  return useMutation({
    mutationFn: (id: string) => api.endRoutine(id, todayIso()),
    onSettled: invalidate,
  });
}

export function useSetSessionOverride() {
  const invalidate = useInvalidateActivity();
  return useMutation({ mutationFn: api.setSessionOverride, onSettled: invalidate });
}

export function useAddExtraActivity() {
  const invalidate = useInvalidateActivity();
  return useMutation({ mutationFn: api.addExtraActivity, onSettled: invalidate });
}

export function useUpdateExtraActivity() {
  const invalidate = useInvalidateActivity();
  return useMutation({
    mutationFn: (input: { id: string; fields: Parameters<typeof api.updateExtraActivity>[1] }) =>
      api.updateExtraActivity(input.id, input.fields),
    onSettled: invalidate,
  });
}

export function useDeleteOverride() {
  const invalidate = useInvalidateActivity();
  return useMutation({ mutationFn: api.deleteOverride, onSettled: invalidate });
}

export function useSaveMealTimes() {
  const invalidate = useInvalidateActivity();
  const user = useCurrentUser();
  return useMutation({
    mutationFn: (times: api.MealTimesInput) => api.saveMealTimes(user.id, times),
    onSettled: invalidate,
  });
}
