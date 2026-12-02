import type { RecipeImportDraft } from '@/domain/recipes/import/draft';
import type { RecipeFormValues } from '../recipe-form-schema';

/** Form parts an imported draft can fill. */
export type ImportTarget =
  | 'title'
  | 'description'
  | 'servings'
  | 'difficulty'
  | 'times'
  | 'ingredients'
  | 'steps'
  | 'notes'
  | 'storage'
  | 'source';

export interface ApplyResult {
  values: RecipeFormValues;
  /** Parts filled from the draft. */
  filled: ImportTarget[];
  /** Parts the draft also had, left as the person had already written them. */
  kept: ImportTarget[];
}

type TextField = {
  [K in keyof RecipeFormValues]: RecipeFormValues[K] extends string ? K : never;
}[keyof RecipeFormValues];

const minutes = (value: number | null) => (value === null ? '' : String(value));

/**
 * Fills the form with an imported draft without overwriting what the person already wrote: a
 * field is only filled while it still holds its initial value. Ingredients and steps are filled
 * only when the form has none (typed rows or pasted text). Classification is left to the
 * classifier, which re-runs on the new content and keeps the person's decisions.
 */
export function applyImportDraft(
  current: RecipeFormValues,
  draft: RecipeImportDraft,
  initial: RecipeFormValues,
): ApplyResult {
  const values: RecipeFormValues = structuredClone(current);
  const filled = new Set<ImportTarget>();
  const kept = new Set<ImportTarget>();

  const isInitial = (field: TextField) => current[field].trim() === initial[field].trim();
  const set = (target: ImportTarget, field: TextField, value: string | null) => {
    if (value === null || value.trim() === '') return;
    if (isInitial(field)) {
      values[field] = value as never;
      filled.add(target);
    } else if (current[field].trim() !== value.trim()) {
      kept.add(target);
    }
  };

  set('title', 'title', draft.title);
  set('description', 'description', draft.description);
  set('servings', 'baseServings', draft.servings === null ? null : String(draft.servings));
  if (draft.difficulty) {
    if (current.difficulty === initial.difficulty) {
      values.difficulty = draft.difficulty;
      filled.add('difficulty');
    } else if (current.difficulty !== draft.difficulty) kept.add('difficulty');
  }
  set('times', 'totalMinutes', draft.totalMinutes === null ? null : minutes(draft.totalMinutes));
  set('times', 'activeMinutes', draft.activeMinutes === null ? null : minutes(draft.activeMinutes));
  set(
    'times',
    'passiveMinutes',
    draft.passiveMinutes === null ? null : minutes(draft.passiveMinutes),
  );
  set('notes', 'notes', draft.notes);
  set('storage', 'storageNotes', draft.storageNotes);
  set('storage', 'freezingNotes', draft.freezingNotes);
  set('storage', 'reheatingNotes', draft.reheatingNotes);
  set('source', 'sourceUrl', draft.source.url);
  set('source', 'sourceAuthor', draft.source.author);

  const hasIngredients =
    current.ingredients.some((r) => r.text.trim() !== '') || current.ingredientsPaste.trim() !== '';
  if (draft.ingredients.length) {
    if (hasIngredients) kept.add('ingredients');
    else {
      values.ingredients = draft.ingredients.map((i) => ({ text: i.text, optional: false }));
      values.ingredientsPaste = '';
      filled.add('ingredients');
    }
  }

  const hasSteps =
    current.steps.some((r) => r.body.trim() !== '') || current.stepsPaste.trim() !== '';
  if (draft.steps.length) {
    if (hasSteps) kept.add('steps');
    else {
      values.steps = draft.steps.map((s) => ({ body: s.body, timer: minutes(s.timerMinutes) }));
      values.stepsPaste = '';
      filled.add('steps');
    }
  }

  // "times" is kept only if nothing of it could be filled.
  if (filled.has('times')) kept.delete('times');
  if (filled.has('storage')) kept.delete('storage');
  if (filled.has('source')) kept.delete('source');
  return { values, filled: [...filled], kept: [...kept] };
}
