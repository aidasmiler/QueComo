import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays } from '@/domain/planner/week';
import { useActiveHousehold } from '@/features/households/active-household';
import { useRealtimeInvalidate } from '@/hooks/use-realtime-invalidate';
import { queryKeys } from '@/lib/query/keys';
import * as api from './api';

export function useHouseholdId() {
  const { active } = useActiveHousehold();
  if (!active) throw new Error('The planner requires an active household');
  return active.id;
}

/** Menu entries of the week that starts on `monday`, kept live across members. */
export function useWeekPlan(monday: string) {
  const householdId = useHouseholdId();
  const sunday = addDays(monday, 6);
  useRealtimeInvalidate('meal-plan', ['meal_plan_entries'], householdId, [
    queryKeys.mealPlanAll(householdId),
  ]);
  return useQuery({
    queryKey: queryKeys.mealPlan(householdId, monday, sunday),
    queryFn: () => api.fetchMealPlan(householdId, monday, sunday),
  });
}

export function useMealPlanRange(from: string, to: string, enabled = true) {
  const householdId = useHouseholdId();
  return useQuery({
    queryKey: queryKeys.mealPlan(householdId, from, to),
    queryFn: () => api.fetchMealPlan(householdId, from, to),
    enabled,
  });
}

function useInvalidatePlan() {
  const qc = useQueryClient();
  const householdId = useHouseholdId();
  return () => qc.invalidateQueries({ queryKey: queryKeys.mealPlanAll(householdId) });
}

export function useAddEntries() {
  const invalidate = useInvalidatePlan();
  return useMutation({ mutationFn: api.addEntries, onSettled: invalidate });
}

export function useUpdateEntry() {
  const invalidate = useInvalidatePlan();
  return useMutation({
    mutationFn: (input: { id: string; patch: Parameters<typeof api.updateEntry>[1] }) =>
      api.updateEntry(input.id, input.patch),
    onSettled: invalidate,
  });
}

export function useDeleteEntries() {
  const invalidate = useInvalidatePlan();
  return useMutation({ mutationFn: api.deleteEntries, onSettled: invalidate });
}
