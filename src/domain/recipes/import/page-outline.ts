import { findDurations } from '../spoken';
import type { DraftStep, ReviewItem } from './draft';

/**
 * Ingredients and steps read from the visible article of a web page (ADR 0012, addendum
 * 2026-12-15). Many recipe blogs publish a Schema.org/Recipe with only the name, photo and times,
 * or none at all, and show the ingredients and the preparation as ordinary headings, paragraphs
 * and lists. The `import-recipe-url` function sends that article as an outline ("# heading",
 * "- list item", one line per paragraph); here we look for the ingredients and steps sections.
 * Pure and rules-based: it never invents anything, and whatever it cannot place is left out.
 */

export interface OutlineRecipe {
  ingredients: string[];
  steps: DraftStep[];
  notes: string | null;
  review: ReviewItem[];
}

type Kind = 'ingredients' | 'steps' | 'notes' | 'other';

// "Ingredienes" (sic) and "Ingrediente" appear on real pages: match the stem, not the word.
const INGREDIENTS =
  /^(?:los\s+)?(?:ingredie\p{L}*|lo que (?:necesitas|necesitamos)|you(?:'ll| will) need)/iu;
const STEPS =
  /^(?:(?:modo|forma|manera) de (?:preparaci[oó]n|elaboraci[oó]n|hacer(?:la|lo)?)|preparaci[oó]n|elaboraci[oó]n|instrucciones|procedimiento|pasos?(?: a seguir)?|paso a paso|c[oó]mo (?:se )?(?:hace|hacer|preparar)|method|instructions|directions|steps|preparation|how to make)(?![\p{L}])/iu;
const NOTES = /^(?:notas?|consejos|trucos|observaciones|notes|tips)(?![\p{L}])/iu;
/** "Para la masa", "For the sauce": a group inside the same section, not a new section. */
const GROUP = /^(?:para|for)\s+(?:el|la|los|las|the)\s+\p{L}/iu;

const MAX_ITEMS = 100;
const MAX_HEADING = 90;

function kindOf(heading: string): Kind {
  const text = heading.replace(/^[\s#*_>•·\-–\p{Extended_Pictographic}️]+/u, '').trim();
  if (INGREDIENTS.test(text)) return 'ingredients';
  if (STEPS.test(text)) return 'steps';
  if (NOTES.test(text)) return 'notes';
  return 'other';
}

interface Section {
  kind: Kind;
  lines: string[];
}

/**
 * Splits the outline at its headings: "# " lines, and short lines that are only a section name
 * ("Ingredientes:", "**Preparación**"), which is how many blogs mark them without <h2>.
 */
function sections(outline: string): Section[] {
  const out: Section[] = [];
  let current: Section | null = null;
  for (const raw of outline.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const isHeading = line.startsWith('# ');
    const text = isHeading ? line.slice(2).trim() : line;
    const kind = text.length <= MAX_HEADING ? kindOf(text) : 'other';
    const labelOnly =
      !isHeading && kind !== 'other' && /^[^.!?]*[:：]?$/.test(text) && text.length <= 40;
    if (isHeading || labelOnly) {
      if (
        isHeading &&
        current &&
        kind === 'other' &&
        GROUP.test(text) &&
        current.kind !== 'other'
      ) {
        current.lines.push(`${text.replace(/[:：]\s*$/, '')}:`);
        continue;
      }
      current = { kind, lines: [] };
      out.push(current);
      continue;
    }
    current?.lines.push(line);
  }
  return out;
}

const stripBullet = (line: string) =>
  line
    .replace(/^-\s+/, '')
    .replace(/^(?:paso\s*\d+|step\s*\d+)\s*[:.)\-–]\s*/i, '')
    .replace(/^\d{1,2}\s*[.)º]\s+/, '')
    .trim();

/** The section of a kind with most lines (a table of contents may repeat the heading empty). */
function richest(all: Section[], kind: Kind): Section | null {
  return all
    .filter((s) => s.kind === kind && s.lines.length > 0)
    .reduce<Section | null>(
      (a, b) => (a === null || b.lines.length > a.lines.length ? b : a),
      null,
    );
}

export function recipeFromOutline(outline: string | undefined | null): OutlineRecipe {
  const result: OutlineRecipe = { ingredients: [], steps: [], notes: null, review: [] };
  if (!outline) return result;
  const all = sections(outline);

  const ingredientSection = richest(all, 'ingredients');
  result.ingredients = (ingredientSection?.lines ?? [])
    .map(stripBullet)
    // A paragraph of prose is not an ingredient line.
    .filter((line) => line.length > 1 && line.length <= 200)
    .slice(0, MAX_ITEMS)
    .map((line) => line.slice(0, 300));

  const stepSection = richest(all, 'steps');
  if (stepSection) {
    // When the preparation is a list, each item is a step and loose paragraphs are comments.
    const listed = stepSection.lines.filter((line) => line.startsWith('- '));
    const lines = listed.length >= 2 ? listed : stepSection.lines;
    for (const [index, body] of lines
      .map(stripBullet)
      .filter((line) => line.length > 2)
      .slice(0, MAX_ITEMS)
      .entries()) {
      const durations = findDurations(body);
      const only = durations.length === 1 ? durations[0] : undefined;
      const timer = only && !only.range && only.minutes <= 10000 ? only.minutes : null;
      result.steps.push({ body: body.slice(0, 4000), timerMinutes: timer });
      if (only?.range) result.review.push({ field: 'steps', reason: 'range', index });
      else if (only?.approximate)
        result.review.push({ field: 'steps', reason: 'approximate', index });
    }
  }

  const notes = richest(all, 'notes');
  if (notes) result.notes = notes.lines.map(stripBullet).join('\n').slice(0, 2000) || null;
  return result;
}
