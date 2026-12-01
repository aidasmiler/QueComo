import { z } from 'zod';
import type { ItemKey } from '@/domain/recipes/catalog';
import { parseNumber } from '@/domain/recipes/quantity';
import { normaliseSourceUrl } from '@/domain/recipes/source-url';
import type { RecipeDetail } from './api';

const optionalMinutes = z
  .string()
  .trim()
  .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 10000), 'minutes');

const itemKey = z.custom<ItemKey>(
  (v) => typeof v === 'string' && /^(def|custom):.+$/.test(v),
  'itemKey',
);

export const recipeFormSchema = z.object({
  title: z.string().trim().min(1, 'titleRequired').max(120, 'titleRequired'),
  description: z.string().max(2000),
  baseServings: z
    .string()
    .trim()
    .refine((v) => {
      const n = parseNumber(v);
      return n !== null && n >= 0.5 && n <= 100;
    }, 'servings'),
  difficulty: z.enum(['', 'easy', 'medium', 'hard']),
  activeMinutes: optionalMinutes,
  passiveMinutes: optionalMinutes,
  totalMinutes: optionalMinutes,
  categories: z.array(itemKey).max(20),
  tagKeys: z.array(itemKey).max(30),
  equipmentStatus: z.enum(['unspecified', 'none', 'defined']),
  methods: z
    .array(z.object({ label: z.string().max(60), utensils: z.array(itemKey).max(20) }))
    .max(5),
  /** Utensils that help but are not needed: never used to hide a recipe. */
  optionalUtensils: z.array(itemKey).max(20),
  sourceUrl: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === '' || normaliseSourceUrl(v) !== null, 'url'),
  sourceAuthor: z.string().max(120),
  notes: z.string().max(4000),
  storageNotes: z.string().max(1000),
  freezingNotes: z.string().max(1000),
  reheatingNotes: z.string().max(1000),
  ingredients: z.array(z.object({ text: z.string().max(300), optional: z.boolean() })),
  steps: z.array(z.object({ body: z.string().max(4000), timer: optionalMinutes })),
  /** Pasted text not yet split into rows (new recipes start here). */
  ingredientsPaste: z.string().max(30000),
  stepsPaste: z.string().max(60000),
});

export type RecipeFormValues = z.infer<typeof recipeFormSchema>;

/**
 * Same shape without the "ready to save" rules (empty title, bad minutes...): what a local draft
 * may legitimately hold. Lengths stay capped so a tampered entry cannot blow up the form.
 */
export const recipeDraftValuesSchema = z.object({
  title: z.string().max(120),
  description: z.string().max(2000),
  baseServings: z.string().max(10),
  difficulty: z.enum(['', 'easy', 'medium', 'hard']),
  activeMinutes: z.string().max(10),
  passiveMinutes: z.string().max(10),
  totalMinutes: z.string().max(10),
  categories: z.array(itemKey).max(20),
  tagKeys: z.array(itemKey).max(30),
  equipmentStatus: z.enum(['unspecified', 'none', 'defined']),
  methods: z
    .array(z.object({ label: z.string().max(60), utensils: z.array(itemKey).max(20) }))
    .max(5),
  optionalUtensils: z.array(itemKey).max(20),
  sourceUrl: z.string().max(2000),
  sourceAuthor: z.string().max(120),
  notes: z.string().max(4000),
  storageNotes: z.string().max(1000),
  freezingNotes: z.string().max(1000),
  reheatingNotes: z.string().max(1000),
  ingredients: z.array(z.object({ text: z.string().max(300), optional: z.boolean() })).max(200),
  steps: z.array(z.object({ body: z.string().max(4000), timer: z.string().max(10) })).max(100),
  ingredientsPaste: z.string().max(30000),
  stepsPaste: z.string().max(60000),
}) satisfies z.ZodType<RecipeFormValues>;

export type ValidationKey =
  | 'titleRequired'
  | 'servings'
  | 'ingredientsRequired'
  | 'stepsRequired'
  | 'minutes'
  | 'url'
  | 'equipmentRequired';

export function toFormValues(recipe?: RecipeDetail): RecipeFormValues {
  return {
    title: recipe?.title ?? '',
    description: recipe?.description ?? '',
    baseServings: recipe ? String(Number(recipe.base_servings)) : '4',
    difficulty: (recipe?.difficulty as RecipeFormValues['difficulty'] | null) ?? '',
    activeMinutes: recipe?.active_minutes?.toString() ?? '',
    passiveMinutes: recipe?.passive_minutes?.toString() ?? '',
    totalMinutes: recipe?.total_minutes?.toString() ?? '',
    categories: recipe?.categoryKeys ?? [],
    tagKeys: recipe?.tagKeys ?? [],
    equipmentStatus: recipe?.equipment.status ?? 'unspecified',
    methods: recipe?.equipment.methods.length
      ? recipe.equipment.methods.map((m) => ({ label: m.label ?? '', utensils: m.utensils }))
      : [{ label: '', utensils: [] }],
    optionalUtensils: recipe?.optionalUtensils ?? [],
    sourceUrl: recipe?.source_url ?? '',
    sourceAuthor: recipe?.source_author ?? '',
    notes: recipe?.notes ?? '',
    storageNotes: recipe?.storage_notes ?? '',
    freezingNotes: recipe?.freezing_notes ?? '',
    reheatingNotes: recipe?.reheating_notes ?? '',
    ingredients: recipe?.ingredients.length
      ? recipe.ingredients.map((i) => ({ text: i.original_text, optional: i.optional }))
      : [],
    steps: recipe?.steps.length
      ? recipe.steps.map((s) => ({ body: s.body, timer: s.timer_minutes?.toString() ?? '' }))
      : [],
    ingredientsPaste: '',
    stepsPaste: '',
  };
}

/** True when a new recipe has anything worth keeping as a draft. */
export function hasDraftContent(values: RecipeFormValues): boolean {
  return (
    values.title.trim() !== '' ||
    values.ingredientsPaste.trim() !== '' ||
    values.stepsPaste.trim() !== '' ||
    values.ingredients.some((r) => r.text.trim() !== '') ||
    values.steps.some((r) => r.body.trim() !== '')
  );
}
