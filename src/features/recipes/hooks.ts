import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '@/features/auth/auth-context';
import { useActiveHousehold } from '@/features/households/active-household';
import { queryKeys } from '@/lib/query/keys';
import * as api from './api';
import { runBulk } from './recipe-selection';

function useHouseholdId() {
  const { active } = useActiveHousehold();
  if (!active) throw new Error('Recipes require an active household');
  return active.id;
}

export function useRecipes() {
  const householdId = useHouseholdId();
  return useQuery({
    queryKey: queryKeys.recipes(householdId),
    queryFn: () => api.fetchRecipes(householdId),
  });
}

export function useRecipe(recipeId: string) {
  return useQuery({
    queryKey: queryKeys.recipe(recipeId),
    queryFn: () => api.fetchRecipe(recipeId),
  });
}

/** Favourites and ratings of the current user for the given recipes, as a map by recipe id. */
export function useRecipeUserState(recipeIds: string[]) {
  const user = useCurrentUser();
  const householdId = useHouseholdId();
  return useQuery({
    queryKey: [...queryKeys.recipeUserState(user.id, householdId), recipeIds.join(',')],
    queryFn: async () => {
      const rows = await api.fetchUserState(recipeIds);
      return new Map(rows.map((row) => [row.recipe_id, row]));
    },
    enabled: recipeIds.length > 0,
  });
}

function useInvalidateRecipes() {
  const qc = useQueryClient();
  const householdId = useHouseholdId();
  return async (recipeId?: string) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.recipes(householdId) }),
      recipeId ? qc.invalidateQueries({ queryKey: queryKeys.recipe(recipeId) }) : null,
    ]);
  };
}

export function useSaveRecipe() {
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: api.saveRecipe,
    onSuccess: (id) => invalidate(id),
  });
}

export function useSetArchived(recipeId: string) {
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: (archived: boolean) => api.setArchived(recipeId, archived),
    onSuccess: () => invalidate(recipeId),
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: api.deleteRecipe,
    onSuccess: async (_, recipe) => {
      qc.removeQueries({ queryKey: queryKeys.recipe(recipe.id) });
      await invalidate();
    },
  });
}

export function useUploadPhoto() {
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: ({
      recipe,
      file,
    }: {
      recipe: Pick<api.Recipe, 'id' | 'household_id' | 'photo_path'>;
      file: Blob;
    }) => api.uploadPhoto(recipe, file),
    onSuccess: (_, { recipe }) => invalidate(recipe.id),
  });
}

/** External cover: the image is shown from its own address, nothing is uploaded. */
export function useSetPhotoUrl() {
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: ({ recipe, url }: { recipe: Pick<api.Recipe, 'id' | 'photo_path'>; url: string }) =>
      api.setPhotoUrl(recipe, url),
    onSuccess: (_, { recipe }) => invalidate(recipe.id),
  });
}

export function useRemovePhoto() {
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: api.removePhoto,
    onSuccess: (_, recipe) => invalidate(recipe.id),
  });
}

export function usePhotoUrl(path: string | null) {
  return useQuery({
    queryKey: ['recipe-photo', path],
    queryFn: () => (path ? api.signedPhotoUrl(path) : null),
    enabled: Boolean(path),
    staleTime: 50 * 60 * 1000,
  });
}

export function useUpdateUserState() {
  const qc = useQueryClient();
  const user = useCurrentUser();
  const householdId = useHouseholdId();
  return useMutation({
    mutationFn: ({
      recipeId,
      patch,
    }: {
      recipeId: string;
      patch: { favorite?: boolean; rating?: number | null };
    }) => api.upsertUserState(recipeId, patch),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.recipeUserState(user.id, householdId) }),
  });
}

/**
 * The same archive/restore/delete operations as the recipe page, on several recipes at once.
 * Each recipe is handled separately (permissions and photo cleanup included) and the list is
 * refreshed once at the end.
 */
export function useBulkRecipeActions() {
  const qc = useQueryClient();
  const invalidate = useInvalidateRecipes();
  const setArchived = useMutation({
    mutationFn: ({ ids, archived }: { ids: readonly string[]; archived: boolean }) =>
      runBulk(ids, (id) => api.setArchived(id, archived)),
    onSettled: () => invalidate(),
  });
  const remove = useMutation({
    mutationFn: async (recipes: readonly Pick<api.Recipe, 'id' | 'photo_path'>[]) => {
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const result = await runBulk([...byId.keys()], (id) =>
        api.deleteRecipe(byId.get(id) as Pick<api.Recipe, 'id' | 'photo_path'>),
      );
      for (const id of result.succeeded) qc.removeQueries({ queryKey: queryKeys.recipe(id) });
      return result;
    },
    onSettled: () => invalidate(),
  });
  return { setArchived, remove, pending: setArchived.isPending || remove.isPending };
}

// --- Import drafts ---------------------------------------------------------------------------

export function useImportDrafts() {
  const householdId = useHouseholdId();
  return useQuery({
    queryKey: queryKeys.importDrafts(householdId),
    queryFn: () => api.fetchImportDrafts(householdId),
  });
}

export function useImportDraft(draftId: string) {
  return useQuery({
    queryKey: queryKeys.importDraft(draftId),
    queryFn: () => api.fetchImportDraft(draftId),
    // The form owns the content once open: refetching would reset what the person is typing.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    // …but the form autosaves without updating this copy, so it must not outlive the page:
    // reopening the draft («Seguir más tarde» → «Por revisar») always reads the saved row again.
    gcTime: 0,
    refetchOnMount: 'always',
  });
}

function useInvalidateImportDrafts() {
  const qc = useQueryClient();
  const householdId = useHouseholdId();
  return () => qc.invalidateQueries({ queryKey: queryKeys.importDrafts(householdId) });
}

export function useCreateImportDraft() {
  const invalidate = useInvalidateImportDrafts();
  return useMutation({ mutationFn: api.createImportDraft, onSuccess: () => invalidate() });
}

export function useUpdateImportDraft() {
  const invalidate = useInvalidateImportDrafts();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Parameters<typeof api.updateImportDraft>[1];
    }) => api.updateImportDraft(id, patch),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteImportDraft() {
  const qc = useQueryClient();
  const invalidate = useInvalidateImportDrafts();
  return useMutation({
    mutationFn: api.deleteImportDraft,
    onSuccess: async (_, id) => {
      qc.removeQueries({ queryKey: queryKeys.importDraft(id) });
      await invalidate();
    },
  });
}

export function useSaveImportedRecipe() {
  const qc = useQueryClient();
  const invalidateDrafts = useInvalidateImportDrafts();
  const invalidate = useInvalidateRecipes();
  return useMutation({
    mutationFn: ({ draftId, input }: { draftId: string; input: api.RecipeInput }) =>
      api.saveImportedRecipe(draftId, input),
    onSuccess: async (id, { draftId }) => {
      qc.removeQueries({ queryKey: queryKeys.importDraft(draftId) });
      await Promise.all([invalidate(id), invalidateDrafts()]);
    },
  });
}
