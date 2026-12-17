/**
 * Ingredient names for the shopping list (PRODUCT_SPEC §10.1). Pure, no I/O.
 *
 * Two ingredients are the same product only when their normalised names are identical:
 * "cebolla" and "cebollas" match, but "tomate" and "tomate triturado", or "leche de vaca" and
 * "leche de avena", stay apart. Nothing is merged because names merely look alike.
 */

/** Amount words that are not part of the product ("sal al gusto" is just "sal"). */
const QUALITATIVE =
  /(?:^|\s)(?:al gusto|a gusto|c\.?\s?s\.?|cantidad (?:suficiente|necesaria)|to taste|as needed)(?=\s|$|[.,;])/gi;

/** "Cebolla (grande), picada" → "Cebolla". Keeps accents and case for display. */
export function cleanName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(QUALITATIVE, ' ')
    .split(/[,;]/)[0]!
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Words that are never singularised (they end in -s in the singular or are invariable). */
const KEEP = new Set([
  'arroz',
  'gas',
  'mas',
  'tres',
  'seis',
  'pais',
  'anis',
  'lunes',
  'atlas',
  'mies',
  'cous',
  'couscous',
  'cuscus',
  'nuez',
  'res',
  'tofu',
  'hummus',
  'mais',
  'peas',
  'chips',
  'oats',
  'asparagus',
  'molasses',
  'swiss',
]);

/**
 * Reduces a word to a stem shared by its singular and plural forms, conservative on purpose:
 * cebolla/cebollas → cebolla, tomate/tomates → tomate, limón/limones → limon, verde/verdes →
 * verd, nuez/nueces → nuez, egg/eggs → egg. It is a comparison key, never shown.
 */
export function singularWord(word: string): string {
  if (word.length <= 3 || KEEP.has(word)) return word;
  if (word.endsWith('ces')) return `${word.slice(0, -3)}z`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  let stem = word.endsWith('s') ? word.slice(0, -1) : word;
  if (stem.length > 3 && stem.endsWith('e') && /[lnrdjy]/.test(stem.at(-2) ?? '')) {
    stem = stem.slice(0, -1);
  }
  return stem;
}

/** The comparison key of a name: lowercase, no accents, no notes, each word in singular. */
export function normaliseName(name: string): string {
  return stripAccents(cleanName(name).toLowerCase())
    .replace(/[^a-z0-9ñ\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singularWord)
    .join(' ');
}

/** True when some word of the name looks plural ("cebollas", "dientes de ajo"). */
export function looksPlural(name: string): boolean {
  return stripAccents(cleanName(name).toLowerCase())
    .split(/\s+/)
    .some((word) => word.length > 3 && !KEEP.has(word) && word.endsWith('s'));
}
