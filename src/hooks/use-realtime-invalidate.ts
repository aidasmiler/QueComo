import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';

type RealtimeTable =
  | 'meal_plan_entries'
  | 'shopping_lists'
  | 'shopping_list_items'
  | 'activity_routines'
  | 'activity_overrides'
  | 'user_meal_times';

/**
 * Refreshes the given queries when another member changes one of the tables (Supabase Realtime,
 * which applies the same RLS as normal reads). Changes are batched for a moment so a burst of
 * edits causes one reload. If Realtime is unavailable, data still refreshes on focus and reload.
 * `scopeColumn` is the column that scopes the rows (the household, or the user for personal data).
 */
export function useRealtimeInvalidate(
  channelName: string,
  tables: RealtimeTable[],
  householdId: string,
  queryKeys: QueryKey[],
  scopeColumn: 'household_id' | 'user_id' = 'household_id',
) {
  const queryClient = useQueryClient();
  // Serialised so callers can pass new arrays on every render without resubscribing.
  const keysJson = JSON.stringify(queryKeys);
  const tablesKey = tables.join(',');

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        for (const key of JSON.parse(keysJson) as QueryKey[]) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }, 250);
    };
    const channel = supabase.channel(`${channelName}:${householdId}`);
    for (const table of tablesKey.split(',')) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `${scopeColumn}=eq.${householdId}` },
        refresh,
      );
      // Deletes carry only the primary key, so they cannot be filtered by household.
      channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, refresh);
    }
    channel.subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelName, householdId, queryClient, tablesKey, keysJson, scopeColumn]);
}
