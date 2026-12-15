import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useHouseholdId } from '@/features/planner/hooks';
import { useRealtimeInvalidate } from '@/hooks/use-realtime-invalidate';
import { queryKeys } from '@/lib/query/keys';
import * as api from './api';

export function useShoppingLists() {
  const householdId = useHouseholdId();
  return useQuery({
    queryKey: queryKeys.shoppingLists(householdId),
    queryFn: () => api.fetchLists(householdId),
  });
}

/** Items of a list, live across members (§29: shared in real time). */
export function useShoppingItems(listId: string | null) {
  const householdId = useHouseholdId();
  useRealtimeInvalidate('shopping', ['shopping_list_items', 'shopping_lists'], householdId, [
    queryKeys.shoppingItemsAll,
    queryKeys.shoppingLists(householdId),
  ]);
  return useQuery({
    queryKey: queryKeys.shoppingItems(listId ?? 'none'),
    queryFn: () => api.fetchItems(listId ?? ''),
    enabled: Boolean(listId),
  });
}

export function useRecipesForShopping(ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: queryKeys.shoppingRecipes(sorted.join(',')),
    queryFn: () => api.fetchRecipesForShopping(sorted),
    staleTime: 0,
  });
}

function useInvalidateShopping() {
  const qc = useQueryClient();
  const householdId = useHouseholdId();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.shoppingLists(householdId) }),
      qc.invalidateQueries({ queryKey: queryKeys.shoppingItemsAll }),
    ]);
}

export function useCreateList() {
  const householdId = useHouseholdId();
  const invalidate = useInvalidateShopping();
  return useMutation({
    mutationFn: (title: string) => api.createList(householdId, title),
    onSuccess: invalidate,
  });
}

export function useUpdateList() {
  const invalidate = useInvalidateShopping();
  return useMutation({
    mutationFn: (input: { id: string; patch: Parameters<typeof api.updateList>[1] }) =>
      api.updateList(input.id, input.patch),
    onSettled: invalidate,
  });
}

export function useAddItem() {
  const invalidate = useInvalidateShopping();
  return useMutation({ mutationFn: api.addItem, onSettled: invalidate });
}

/**
 * Updates an item optimistically (ticking it off must feel instant in the shop) and rolls back
 * if the server refuses, so a change is never shown as saved when it was not (§29).
 */
export function useUpdateItem(listId: string) {
  const qc = useQueryClient();
  const key = queryKeys.shoppingItems(listId);
  return useMutation({
    mutationFn: (input: { id: string; patch: Parameters<typeof api.updateItem>[1] }) =>
      api.updateItem(input.id, input.patch),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<api.ShoppingItem[]>(key);
      qc.setQueryData<api.ShoppingItem[]>(key, (items) =>
        items?.map((item) => (item.id === input.id ? { ...item, ...input.patch } : item)),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useDeleteItems(listId: string) {
  const qc = useQueryClient();
  const key = queryKeys.shoppingItems(listId);
  return useMutation({
    mutationFn: api.deleteItems,
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<api.ShoppingItem[]>(key);
      qc.setQueryData<api.ShoppingItem[]>(key, (items) =>
        items?.filter((item) => !ids.includes(item.id)),
      );
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useSyncList() {
  const invalidate = useInvalidateShopping();
  return useMutation({ mutationFn: api.syncList, onSuccess: invalidate });
}
