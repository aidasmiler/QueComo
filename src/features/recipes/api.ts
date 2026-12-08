import type { PageData } from '@/domain/recipes/import/schema-org';
import { socialProvider, type OEmbedData } from '@/domain/recipes/import/social';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase/client';
import { AppError, unwrap } from '@/lib/supabase/errors';
import type { Database } from '@/lib/supabase/database.types';
import { rowKey, type ItemKey, type ItemRef } from '@/domain/recipes/catalog';
import type { EquipmentStatus, RecipeEquipment } from '@/domain/recipes/equipment';

type Tables = Database['public']['Tables'];
export type Recipe = Tables['recipes']['Row'];
export type RecipeIngredient = Tables['recipe_ingredients']['Row'];
export type RecipeStep = Tables['recipe_steps']['Row'];
export type RecipeUserState = Tables['recipe_user_state']['Row'];
export type Difficulty = 'easy' | 'medium' | 'hard';

export interface RecipeSummary extends Recipe {
  categoryKeys: ItemKey[];
  tagKeys: ItemKey[];
  equipment: RecipeEquipment;
  /** Utensils marked optional: shown, never used to decide whether it can be made. */
  optionalUtensils: ItemKey[];
  /** Minimal ingredient lines, enough to check diet restrictions in lists. */
  dietIngredients: { original_text: string; name: string | null; optional: boolean }[];
}

export interface RecipeDetail extends RecipeSummary {
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

/**
 * Shape sent to the save_recipe RPC (supabase/migrations/20261127120000_recipe_catalogs.sql).
 * `tags` (legacy free text) is left out so the stored value is kept untouched.
 */
export interface RecipeInput {
  id?: string;
  household_id: string;
  title: string;
  description: string | null;
  base_servings: number;
  difficulty: Difficulty | null;
  active_minutes: number | null;
  passive_minutes: number | null;
  total_minutes: number | null;
  source_url: string | null;
  source_author: string | null;
  notes: string | null;
  storage_notes: string | null;
  freezing_notes: string | null;
  reheating_notes: string | null;
  categories: ItemRef[];
  tag_links: ItemRef[];
  equipment_status: EquipmentStatus;
  methods: { label: string | null; utensils: ItemRef[] }[];
  optional_utensils: ItemRef[];
  /** Suggestion ids the person rejected (`category:def:pasta`...). */
  dismissed_suggestions: string[];
  ingredients: {
    original_text: string;
    quantity: number | null;
    unit: string | null;
    name: string;
    scalable: boolean;
    optional: boolean;
  }[];
  steps: { body: string; timer_minutes: number | null }[];
}

const PHOTO_BUCKET = 'recipe-photos';

const LINKS =
  'recipe_category_links(category_id, category_def_id), recipe_tag_links(tag_def_id, household_tag_id), recipe_methods(position, label, recipe_method_utensils(utensil_def_id, household_utensil_id)), recipe_optional_utensils(utensil_def_id, household_utensil_id), diet_ingredients:recipe_ingredients(original_text, name, optional)';

export async function fetchRecipes(householdId: string): Promise<RecipeSummary[]> {
  const { data, error } = await supabase
    .from('recipes')
    .select(`*, ${LINKS}`)
    .eq('household_id', householdId)
    .order('updated_at', { ascending: false });
  return unwrap({ data: data as unknown as RecipeRow[] | null, error }).map(toSummary);
}

type RecipeRow = Recipe & {
  recipe_category_links: { category_id: string | null; category_def_id: string | null }[];
  recipe_tag_links: { tag_def_id: string | null; household_tag_id: string | null }[];
  recipe_methods: {
    position: number;
    label: string | null;
    recipe_method_utensils: {
      utensil_def_id: string | null;
      household_utensil_id: string | null;
    }[];
  }[];
  recipe_optional_utensils: {
    utensil_def_id: string | null;
    household_utensil_id: string | null;
  }[];
  diet_ingredients?: RecipeSummary['dietIngredients'];
  recipe_ingredients?: RecipeIngredient[];
  recipe_steps?: RecipeStep[];
};

function toSummary(row: RecipeRow): RecipeSummary {
  const {
    recipe_category_links: categories,
    recipe_tag_links: tags,
    recipe_methods: methods,
    recipe_optional_utensils: optional,
    diet_ingredients: dietIngredients,
    recipe_ingredients: _i,
    recipe_steps: _s,
    ...rest
  } = row;
  void _i;
  void _s;
  return {
    ...rest,
    categoryKeys: categories.map((l) => rowKey(l.category_def_id, l.category_id)),
    tagKeys: tags.map((l) => rowKey(l.tag_def_id, l.household_tag_id)),
    optionalUtensils: (optional ?? []).map((u) => rowKey(u.utensil_def_id, u.household_utensil_id)),
    dietIngredients: dietIngredients ?? [],
    equipment: {
      status: rest.equipment_status as EquipmentStatus,
      methods: [...methods]
        .sort((a, b) => a.position - b.position)
        .map((m) => ({
          label: m.label,
          utensils: m.recipe_method_utensils.map((u) =>
            rowKey(u.utensil_def_id, u.household_utensil_id),
          ),
        })),
    },
  };
}

export async function fetchRecipe(recipeId: string): Promise<RecipeDetail | null> {
  const { data, error } = await supabase
    .from('recipes')
    .select(`*, ${LINKS}, recipe_ingredients(*), recipe_steps(*)`)
    .eq('id', recipeId)
    .maybeSingle();
  const row = unwrap({ data: data as unknown as RecipeRow | null, error });
  if (!row) return null;
  return {
    ...toSummary(row),
    ingredients: [...(row.recipe_ingredients ?? [])].sort((a, b) => a.position - b.position),
    steps: [...(row.recipe_steps ?? [])].sort((a, b) => a.position - b.position),
  };
}

export async function saveRecipe(input: RecipeInput): Promise<string> {
  return unwrap(await supabase.rpc('save_recipe', { p_recipe: input as never }));
}

/** Throws when no row changed: RLS hid it, or another member already deleted it. */
function expectRow(rows: { id: string }[]) {
  if (!rows.length) throw new AppError('server', 'QC_FORBIDDEN', 'recipe not changed');
}

export async function setArchived(recipeId: string, archived: boolean) {
  expectRow(
    unwrap(
      await supabase
        .from('recipes')
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq('id', recipeId)
        .select('id'),
    ),
  );
}

export async function deleteRecipe(recipe: Pick<Recipe, 'id' | 'photo_path'>) {
  expectRow(unwrap(await supabase.from('recipes').delete().eq('id', recipe.id).select('id')));
  if (recipe.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([recipe.photo_path]);
}

export async function fetchUserState(recipeIds: string[]): Promise<RecipeUserState[]> {
  if (!recipeIds.length) return [];
  return unwrap(await supabase.from('recipe_user_state').select('*').in('recipe_id', recipeIds));
}

export async function upsertUserState(
  recipeId: string,
  patch: { favorite?: boolean; rating?: number | null },
) {
  // Not an upsert: PostgREST's ON CONFLICT DO UPDATE would also set recipe_id, which is not an
  // updatable column (only favorite and rating are granted). Update first, insert if missing.
  const updated = unwrap(
    await supabase
      .from('recipe_user_state')
      .update(patch)
      .eq('recipe_id', recipeId)
      .select('recipe_id'),
  );
  if (updated.length) return;
  const { error } = await supabase
    .from('recipe_user_state')
    .insert({ recipe_id: recipeId, ...patch });
  // 23505: a parallel request created the row first, so apply the change to it.
  if (error?.code === '23505') {
    unwrap(await supabase.from('recipe_user_state').update(patch).eq('recipe_id', recipeId));
    return;
  }
  unwrap({ data: null, error });
}

/** Uploads a (pre-resized) photo, makes it the cover (replacing any external one). */
export async function uploadPhoto(
  recipe: Pick<Recipe, 'id' | 'household_id' | 'photo_path'>,
  file: Blob,
) {
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${recipe.household_id}/${recipe.id}/${crypto.randomUUID()}.${extension}`;
  unwrap(
    await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false }),
  );
  const linked = await supabase
    .from('recipes')
    .update({ photo_path: path, photo_url: null })
    .eq('id', recipe.id);
  if (linked.error) {
    // Never leave an uploaded file that no recipe points to.
    await supabase.storage.from(PHOTO_BUCKET).remove([path]);
    unwrap(linked);
  }
  if (recipe.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([recipe.photo_path]);
  return path;
}

/**
 * Makes an external HTTPS image the cover, shown straight from its address: nothing is copied to
 * Storage. A previous uploaded photo is deleted.
 */
export async function setPhotoUrl(recipe: Pick<Recipe, 'id' | 'photo_path'>, url: string) {
  unwrap(
    await supabase.from('recipes').update({ photo_url: url, photo_path: null }).eq('id', recipe.id),
  );
  if (recipe.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([recipe.photo_path]);
}

export async function removePhoto(recipe: Pick<Recipe, 'id' | 'photo_path'>) {
  unwrap(
    await supabase
      .from('recipes')
      .update({ photo_path: null, photo_url: null })
      .eq('id', recipe.id),
  );
  if (recipe.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([recipe.photo_path]);
}

/** Private bucket: photos are served through short-lived signed URLs. */
export async function signedPhotoUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 60 * 60);
  return error ? null : data.signedUrl;
}

// ---------------------------------------------------------------------------------------------
// Import drafts ("Guardar para revisar después", supabase/migrations/20261202120000_*.sql)
// ---------------------------------------------------------------------------------------------

export type ImportDraftRow = Tables['recipe_import_drafts']['Row'];
type ImportDraftInsert = Tables['recipe_import_drafts']['Insert'];
type ImportDraftUpdate = Tables['recipe_import_drafts']['Update'];

/** Listed fields only: the form can be large and the list does not need it. */
export type ImportDraftSummary = Pick<
  ImportDraftRow,
  'id' | 'method' | 'status' | 'source_url' | 'title' | 'error' | 'updated_at' | 'created_by'
>;

export async function fetchImportDrafts(householdId: string): Promise<ImportDraftSummary[]> {
  return unwrap(
    await supabase
      .from('recipe_import_drafts')
      .select('id, method, status, source_url, title, error, updated_at, created_by')
      .eq('household_id', householdId)
      .order('updated_at', { ascending: false }),
  );
}

export async function fetchImportDraft(draftId: string): Promise<ImportDraftRow | null> {
  return unwrap(
    await supabase.from('recipe_import_drafts').select('*').eq('id', draftId).maybeSingle(),
  );
}

export async function createImportDraft(input: ImportDraftInsert): Promise<string> {
  const { data, error } = await supabase
    .from('recipe_import_drafts')
    .insert(input)
    .select('id')
    .single();
  return unwrap<{ id: string }>({ data, error }).id;
}

export async function updateImportDraft(draftId: string, patch: ImportDraftUpdate) {
  const rows = unwrap(
    await supabase.from('recipe_import_drafts').update(patch).eq('id', draftId).select('id'),
  );
  if (!rows.length) throw new AppError('server', 'QC_IMPORT_DRAFT_GONE', 'draft not found');
}

export async function deleteImportDraft(draftId: string) {
  unwrap(await supabase.from('recipe_import_drafts').delete().eq('id', draftId));
}

/** Creates the recipe and deletes the draft in one transaction (never two recipes). */
export async function saveImportedRecipe(draftId: string, input: RecipeInput): Promise<string> {
  return unwrap(
    await supabase.rpc('save_imported_recipe', { p_draft_id: draftId, p_recipe: input as never }),
  );
}

// ---------------------------------------------------------------------------------------------
// Web import (Edge Function supabase/functions/import-recipe-url, ADR 0012)
// ---------------------------------------------------------------------------------------------

const IMPORT_FUNCTION = 'import-recipe-url';

/** Why reading a link failed: shown as "no hemos podido leer la página". */
export class WebImportError extends Error {}

async function callImport(body: { url: string; kind?: 'image' | 'oembed' }): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('auth', 'QC_NOT_AUTHENTICATED', 'no session');
  let response: Response;
  try {
    response = await fetch(`${env.supabaseUrl}/functions/v1/${IMPORT_FUNCTION}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        apikey: env.supabaseKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new WebImportError('unreachable');
  }
  // 404: the function is not deployed yet; anything else: unavailable right now.
  if (!response.ok) throw new WebImportError(response.status === 404 ? 'missing' : 'unreachable');
  return response;
}

/** JSON-LD blocks and meta tags of a public page, or the reason it could not be read. */
export async function fetchRecipePage(url: string): Promise<PageData> {
  const result = (await (await callImport({ url })).json()) as Partial<PageData> & {
    error?: string;
  };
  if (result.error || !Array.isArray(result.jsonLd) || typeof result.meta !== 'object') {
    throw new WebImportError(result.error ?? 'unreachable');
  }
  return {
    finalUrl: typeof result.finalUrl === 'string' ? result.finalUrl : url,
    jsonLd: result.jsonLd.filter((b): b is string => typeof b === 'string'),
    meta: (result.meta ?? {}) as Record<string, string>,
  };
}

export type ImageLinkProblem = 'blocked' | 'notImage' | 'unreachable';

/**
 * Why an image link did not load in the browser, asked to the import function (which can read it
 * from the server side): an image it can read → its server refuses to be shown on other sites;
 * a page → not an image; anything else → unreachable.
 */
export async function diagnoseImageLink(url: string): Promise<ImageLinkProblem> {
  try {
    const response = await callImport({ url, kind: 'image' });
    if ((response.headers.get('content-type') ?? '').startsWith('image/')) {
      await response.body?.cancel();
      return 'blocked';
    }
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    return result.error === 'not_image' || result.error === 'not_html' ? 'notImage' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/**
 * TikTok answers its public oEmbed with an empty caption to servers (e.g. Supabase) but usually
 * not to a person's own browser, so ask it from here first. If the browser cannot (CORS, offline,
 * blocked) or gets no caption either, fall back to the Edge Function.
 */
async function tiktokOEmbedFromBrowser(url: string): Promise<OEmbedData | null> {
  try {
    const response = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;
    const title = text(data.title, 5000);
    if (!title) return null;
    return {
      title,
      authorName: text(data.author_name, 120),
      thumbnailUrl: text(data.thumbnail_url, 2000),
      provider: text(data.provider_name, 60) ?? 'TikTok',
    };
  } catch {
    return null;
  }
}

/** Caption, author and thumbnail of a TikTok or YouTube post (official oEmbed, no key). */
export async function fetchOEmbed(url: string): Promise<OEmbedData> {
  if (socialProvider(url) === 'tiktok') {
    const fromBrowser = await tiktokOEmbedFromBrowser(url);
    if (fromBrowser) return fromBrowser;
  }
  const result = (await (await callImport({ url, kind: 'oembed' })).json()) as {
    oembed?: OEmbedData;
    error?: string;
  };
  if (result.error || !result.oembed) throw new WebImportError(result.error ?? 'unreachable');
  return result.oembed;
}
