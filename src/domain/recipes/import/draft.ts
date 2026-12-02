/**
 * Common recipe draft (PRODUCT_SPEC §107.5). Every way of creating a recipe (typing, pasting the
 * full text, dictating and, later, URL/JSON-LD, OCR or AI providers) produces this shape, which
 * then fills the same simplified form, classifier, validation and `save_recipe`.
 *
 * It holds structured data directly (a future JSON-LD adapter fills the fields without turning
 * them into text) plus the original text, kept only while the person reviews it.
 */

/** How the draft was created: pasted text, dictation, or a link (web page or social post). */
export type ImportMethod = 'text' | 'dictation' | 'url';

/** Why a piece of the draft deserves a second look before saving. */
export type ReviewReason =
  /** We picked it with a rule of thumb (e.g. the title of a dictated recipe). */
  | 'guessed'
  /** "unos 200 g", "un par de", "unos 10 minutos": read as a number, but not exact. */
  | 'approximate'
  /** "10-15 minutos", "4-6 personas": we did not choose a single value. */
  | 'range'
  /** Several ingredients may have been joined into one line (dictation without pauses). */
  | 'merged'
  /** The amount is not a measure we recognise ("un reto de sal y un poco"). */
  | 'unclear'
  /** Nothing was found for a required part. */
  | 'missing';

export type ReviewField =
  | 'title'
  | 'servings'
  | 'ingredients'
  | 'steps'
  | 'totalMinutes'
  | 'activeMinutes'
  | 'passiveMinutes';

export interface ReviewItem {
  field: ReviewField;
  reason: ReviewReason;
  /** Position in `ingredients` or `steps` when the note is about one line. */
  index?: number;
}

export interface DraftIngredient {
  /** The line as written or dictated; quantity and unit are read from it when saving. */
  text: string;
}

export interface DraftStep {
  body: string;
  /** Only when the step names exactly one explicit time ("durante diez minutos"). */
  timerMinutes: number | null;
}

export type DraftDifficulty = 'easy' | 'medium' | 'hard';

export interface RecipeImportDraft {
  source: {
    method: ImportMethod;
    url: string | null;
    author: string | null;
    /** The text as received, shown during the review and never saved with the recipe. */
    originalText: string | null;
  };
  title: string | null;
  description: string | null;
  servings: number | null;
  difficulty: DraftDifficulty | null;
  totalMinutes: number | null;
  activeMinutes: number | null;
  passiveMinutes: number | null;
  ingredients: DraftIngredient[];
  steps: DraftStep[];
  notes: string | null;
  storageNotes: string | null;
  freezingNotes: string | null;
  reheatingNotes: string | null;
  review: ReviewItem[];
}

export function emptyImportDraft(
  method: ImportMethod,
  originalText: string | null,
): RecipeImportDraft {
  return {
    source: { method, url: null, author: null, originalText },
    title: null,
    description: null,
    servings: null,
    difficulty: null,
    totalMinutes: null,
    activeMinutes: null,
    passiveMinutes: null,
    ingredients: [],
    steps: [],
    notes: null,
    storageNotes: null,
    freezingNotes: null,
    reheatingNotes: null,
    review: [],
  };
}
