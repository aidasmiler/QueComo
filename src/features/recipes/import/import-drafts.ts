import { z } from 'zod';
import type { ImportMethod, RecipeImportDraft } from '@/domain/recipes/import/draft';
import { splitIngredientLines, splitSteps } from '@/domain/recipes/paste';
import { recipeDraftValuesSchema, type RecipeFormValues } from '../recipe-form-schema';
import type { ImportTarget } from './apply-draft';

/**
 * Saved import drafts ("Guardar para revisar después", ADR 0011): what the person keeps in
 * Supabase while a recipe is not ready yet. Pure helpers shared by the API, the list and the form.
 */

export type ImportDraftStatus = 'pending' | 'ready' | 'attention';

/** Why the last extraction needs the person. Translated in `recipes.drafts.errors.*`. */
export type ImportDraftError =
  | 'unreachable'
  | 'notRecipe'
  | 'partial'
  | 'unavailable'
  | 'socialNoRecipe'
  | 'socialNoText'
  | 'instagram';

const text = (max: number) => z.string().max(max);
const reviewItemSchema = z.object({
  field: z.enum([
    'title',
    'servings',
    'ingredients',
    'steps',
    'totalMinutes',
    'activeMinutes',
    'passiveMinutes',
  ]),
  reason: z.enum(['guessed', 'approximate', 'range', 'merged', 'unclear', 'missing']),
  index: z.number().int().min(0).max(1000).optional(),
});
const nullableNumber = z.number().min(0).max(20000).nullable();

export const recipeImportDraftSchema = z.object({
  source: z.object({
    method: z.enum(['text', 'dictation', 'url']),
    url: text(2000).nullable(),
    author: text(120).nullable(),
    originalText: text(30000).nullable(),
  }),
  title: text(300).nullable(),
  description: text(2000).nullable(),
  servings: z.number().min(0).max(1000).nullable(),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable(),
  totalMinutes: nullableNumber,
  activeMinutes: nullableNumber,
  passiveMinutes: nullableNumber,
  ingredients: z.array(z.object({ text: text(300) })).max(200),
  steps: z
    .array(z.object({ body: text(4000), timerMinutes: z.number().min(0).max(10000).nullable() }))
    .max(100),
  notes: text(4000).nullable(),
  storageNotes: text(1000).nullable(),
  freezingNotes: text(1000).nullable(),
  reheatingNotes: text(1000).nullable(),
  review: z.array(reviewItemSchema).max(300),
}) satisfies z.ZodType<RecipeImportDraft>;

const targetSchema = z.enum([
  'title',
  'description',
  'servings',
  'difficulty',
  'times',
  'ingredients',
  'steps',
  'notes',
  'storage',
  'source',
]) satisfies z.ZodType<ImportTarget>;

/** The last import applied to the form, so the review card and a retry survive a reload. */
const lastImportSchema = z.object({
  draft: recipeImportDraftSchema,
  /** Form before that import ("Deshacer"). */
  before: recipeDraftValuesSchema,
  /** Form right after that import: fields still equal to it were not edited by the person. */
  after: recipeDraftValuesSchema,
  filled: z.array(targetSchema).max(20),
  kept: z.array(targetSchema).max(20),
});
export type LastImport = z.infer<typeof lastImportSchema>;

/**
 * External photo of the draft (shown from its own address, never uploaded): suggested by the
 * imported page or social post (`recipe`/`page`/`post`) or pasted by the person (`link`), and the decision taken.
 */
const photoSchema = z.object({
  url: z.string().max(2000),
  origin: z.enum(['recipe', 'page', 'post', 'link']),
  state: z.enum(['suggested', 'accepted', 'removed']),
});
export type DraftPhoto = z.infer<typeof photoSchema>;

export const storedFormSchema = z.object({
  v: z.literal(1),
  values: recipeDraftValuesSchema,
  dismissed: z.array(z.string().max(200)).max(200),
  lastImport: lastImportSchema.nullable(),
  photo: photoSchema.nullable().optional(),
});
export type StoredForm = z.infer<typeof storedFormSchema>;

/** Reads the `form` column; anything malformed is ignored (the link and text are still there). */
export function readStoredForm(raw: unknown): StoredForm | null {
  const parsed = storedFormSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** What a draft still lacks to become a recipe with the usual validations. */
export function missingParts(values: RecipeFormValues): ('title' | 'ingredients' | 'steps')[] {
  const missing: ('title' | 'ingredients' | 'steps')[] = [];
  if (values.title.trim() === '') missing.push('title');
  const ingredients =
    values.ingredients.some((r) => r.text.trim() !== '') ||
    splitIngredientLines(values.ingredientsPaste).length > 0;
  if (!ingredients) missing.push('ingredients');
  const steps =
    values.steps.some((r) => r.body.trim() !== '') || splitSteps(values.stepsPaste).length > 0;
  if (!steps) missing.push('steps');
  return missing;
}

/**
 * Status shown in the list: a link nobody has imported yet is pending; a failed extraction or a
 * draft without its required parts needs the person; anything else is ready to review.
 */
export function draftStatus(
  method: ImportMethod,
  values: RecipeFormValues | null,
  error: ImportDraftError | null,
): ImportDraftStatus {
  if (error) return 'attention';
  if (!values) return method === 'url' ? 'pending' : 'attention';
  const missing = missingParts(values);
  if (method === 'url' && missing.length === 3) return 'pending';
  return missing.length ? 'attention' : 'ready';
}

/** First web address in a shared text ("Mira esta receta https://…"), as written. */
export function findUrl(input: string): string | null {
  return /https?:\/\/[^\s<>"']+/i.exec(input)?.[0]?.replace(/[),.;:!?]+$/, '') ?? null;
}

/** Host of a link, to show it short ("www.recetas.com"). */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Maps the reason a page could not be read to what the draft shows. */
export function webImportError(code: string): ImportDraftError {
  if (code === 'missing') return 'unavailable';
  if (code === 'not_html') return 'notRecipe';
  return 'unreachable';
}
