import { emptyImportDraft, type RecipeImportDraft } from './draft';
import { recipeFromOutline } from './page-outline';

/**
 * Schema.org/Recipe (JSON-LD) → common recipe draft (§107.5, ADR 0012). Pure: it receives what the
 * `import-recipe-url` Edge Function read from the page and never fetches anything.
 */

export interface PageData {
  finalUrl: string;
  jsonLd: string[];
  meta: Record<string, string>;
  /** Visible article as an outline (see page-outline.ts); absent from older function versions. */
  outline?: string;
}

export type PhotoOrigin = 'recipe' | 'page';

export interface PhotoSuggestion {
  url: string;
  /** `recipe`: Recipe.image; `page`: og:image of the page (only when it looks like the dish). */
  origin: PhotoOrigin;
}

export interface WebImport {
  draft: RecipeImportDraft;
  /** false: the page has no recognisable recipe (the draft only keeps the link). */
  found: boolean;
  /** true when a required part (ingredients or steps) is missing. */
  partial: boolean;
  photo: PhotoSuggestion | null;
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Node = { [key: string]: Json };

const isNode = (value: Json | undefined): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asArray = (value: Json | undefined): Json[] =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];

function hasType(node: Node, type: string): boolean {
  return asArray(node['@type']).some(
    (t) => typeof t === 'string' && t.replace(/^.*[/#:]/, '').toLowerCase() === type.toLowerCase(),
  );
}

/** Every object in the JSON-LD, including @graph members and nested values. */
function* walk(value: Json, depth = 0): Generator<Node> {
  if (depth > 8) return;
  if (Array.isArray(value)) {
    for (const item of value) yield* walk(item, depth + 1);
  } else if (isNode(value)) {
    yield value;
    for (const [key, child] of Object.entries(value)) {
      if (
        key === '@graph' ||
        key === 'mainEntity' ||
        key === 'itemListElement' ||
        key === 'hasPart'
      ) {
        yield* walk(child, depth + 1);
      }
    }
  }
}

function parseBlock(text: string): Json | null {
  try {
    return JSON.parse(text) as Json;
  } catch {
    // Some sites leave control characters or trailing commas: one forgiving retry.
    try {
      return JSON.parse(text.replace(/\p{Cc}+/gu, ' ').replace(/,\s*([}\]])/g, '$1')) as Json;
    } catch {
      return null;
    }
  }
}

export function findRecipe(jsonLd: readonly string[]): Node | null {
  for (const block of jsonLd) {
    const parsed = parseBlock(block);
    if (parsed === null) continue;
    for (const node of walk(parsed)) if (hasType(node, 'Recipe')) return node;
  }
  return null;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  deg: '°',
  ntilde: 'ñ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  uuml: 'ü',
  iexcl: '¡',
  iquest: '¿',
};

/** Plain text: HTML tags removed, entities decoded, whitespace collapsed. */
export function cleanText(value: Json | undefined, max = 4000): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value)
    .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z]+\d*);/gi, (whole, code: string) => {
      if (code.startsWith('#x') || code.startsWith('#X')) {
        return String.fromCodePoint(parseInt(code.slice(2), 16));
      }
      if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return text ? text.slice(0, max) : null;
}

/** ISO 8601 durations ("PT1H30M", "P0DT0H45M") in minutes; anything else is ignored. */
export function isoMinutes(value: Json | undefined): number | null {
  if (typeof value !== 'string') return null;
  const m =
    /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      value.trim(),
    );
  if (!m || value.trim().toUpperCase() === 'P' || value.trim().toUpperCase() === 'PT') return null;
  const [, d, h, min, s] = m;
  const total =
    Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(min ?? 0) + Number(s ?? 0) / 60;
  const rounded = Math.round(total);
  return rounded > 0 && rounded <= 20000 ? rounded : null;
}

/** "4", "4 raciones", ["4", "4 servings"], "4-6 personas" → the first number (lowest of a range). */
function servings(value: Json | undefined): { value: number | null; range: boolean } {
  for (const item of asArray(value)) {
    const text = typeof item === 'number' ? String(item) : typeof item === 'string' ? item : '';
    const m = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|a|to)\s*(\d+))?/.exec(text);
    if (m?.[1]) {
      const n = Number(m[1].replace(',', '.'));
      if (n > 0 && n <= 100) return { value: n, range: Boolean(m[2]) };
    }
  }
  return { value: null, range: false };
}

/** recipeInstructions: text, list of texts, HowToStep, HowToSection with steps. */
function steps(value: Json | undefined): string[] {
  const out: string[] = [];
  const visit = (item: Json, depth: number) => {
    if (depth > 4) return;
    if (typeof item === 'string') {
      const text = cleanText(item);
      if (!text) return;
      // A single text block: one step per numbered sentence, or else one per line.
      const parts = text.split(/(?:^|\s)(?=\d{1,2}[.)]\s)/).map((p) => p.trim());
      const numbered = parts.filter((p) => /^\d{1,2}[.)]\s/.test(p));
      const lines =
        numbered.length >= 2
          ? // An unnumbered intro is not a step, and neither is what follows the last step on
            // its own lines (links to other recipes, "Otras ideas…").
            numbered.map((p, i) =>
              (i === numbered.length - 1 ? (p.split('\n')[0] ?? '') : p).replace(/\n/g, ' '),
            )
          : text.split(/\n+/);
      out.push(...lines.map((l) => l.replace(/^\s*\d{1,2}[.)]\s*/, '').trim()).filter(Boolean));
    } else if (Array.isArray(item)) {
      for (const child of item) visit(child, depth + 1);
    } else if (isNode(item)) {
      if (hasType(item, 'HowToSection') || item.itemListElement !== undefined) {
        visit(item.itemListElement ?? [], depth + 1);
      } else {
        const text = cleanText(item.text ?? item.name ?? item.description);
        if (text) out.push(text);
      }
    }
  };
  visit(value ?? null, 0);
  return out.filter((s) => s.length > 1).slice(0, 100);
}

function personName(value: Json | undefined): string | null {
  for (const item of asArray(value)) {
    const name =
      typeof item === 'string'
        ? cleanText(item, 120)
        : isNode(item)
          ? cleanText(item.name, 120)
          : null;
    if (name) return name;
  }
  return null;
}

function imageUrl(value: Json | undefined, base: string): string | null {
  for (const item of asArray(value)) {
    const raw =
      typeof item === 'string' ? item : isNode(item) ? (item.url ?? item.contentUrl) : null;
    if (typeof raw !== 'string') continue;
    const url = absoluteHttpUrl(raw, base);
    if (url) return url;
  }
  return null;
}

function absoluteHttpUrl(raw: string, base: string): string | null {
  try {
    const url = new URL(raw.trim(), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const GENERIC_IMAGE =
  /(logo|favicon|icon|sprite|banner|header|placeholder|default|avatar|share[-_]?image|social[-_]?(card|share)|og[-_]?default|blank|pixel|spacer)/i;

/**
 * og:image only when it plausibly shows the dish: not an SVG, a logo, a banner or a generic
 * share card, and not the same picture for the whole site (we only see one page, so we refuse
 * images whose path looks site-wide: at the root or in a theme/brand folder).
 */
export function plausibleDishImage(raw: string, base: string): string | null {
  const url = absoluteHttpUrl(raw, base);
  if (!url) return null;
  const { pathname } = new URL(url);
  if (/\.svg($|\?)/i.test(pathname) || GENERIC_IMAGE.test(pathname)) return null;
  if (/\/(themes?|brand|branding|static\/img|assets\/img)\//i.test(pathname)) return null;
  if (pathname.split('/').filter(Boolean).length < 2) return null;
  return url;
}

/** "Pizza de burrata, receta paso a paso | Blog" → "Pizza de burrata, receta paso a paso". */
function pageTitle(meta: Record<string, string>): string | null {
  const site = meta['og:site_name']?.trim();
  const candidates = [meta.h1, meta['og:title'], meta.title];
  for (const raw of candidates) {
    let title = cleanText(raw, 300);
    if (!title) continue;
    if (site && title.length > site.length) {
      title = title.replace(new RegExp(`\\s*[|·–—-]\\s*${escapeRegExp(site)}\\s*$`, 'i'), '');
    }
    title = title.trim().slice(0, 120);
    if (title) return title;
  }
  return null;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function photoFrom(recipe: Node | null, page: PageData, base: string): PhotoSuggestion | null {
  const recipeImage = recipe ? imageUrl(recipe.image, base) : null;
  if (recipeImage) return { url: recipeImage, origin: 'recipe' };
  const og =
    page.meta['og:image'] ?? page.meta['og:image:secure_url'] ?? page.meta['twitter:image'];
  const ogUrl = og ? plausibleDishImage(og, base) : null;
  return ogUrl ? { url: ogUrl, origin: 'page' } : null;
}

/**
 * Builds the draft from what the page offered: Schema.org/Recipe first, and the visible article
 * for the ingredients or steps the structured data leaves out. Missing parts stay empty.
 */
export function draftFromPage(page: PageData, requestedUrl: string): WebImport {
  const base = page.finalUrl || requestedUrl;
  const draft = emptyImportDraft('url', null);
  draft.source.url = requestedUrl;
  const recipe = findRecipe(page.jsonLd);
  const article = recipeFromOutline(page.outline);

  if (!recipe) {
    // No structured data: only an article with both ingredients and steps counts as a recipe.
    // Otherwise we don't know what the page shows: no title, no photo.
    if (article.ingredients.length < 2 || !article.steps.length) {
      draft.review.push({ field: 'title', reason: 'missing' });
      return { draft, found: false, partial: true, photo: null };
    }
    draft.title = pageTitle(page.meta);
    if (!draft.title) draft.review.push({ field: 'title', reason: 'missing' });
    draft.description = cleanText(page.meta['og:description'] ?? page.meta.description, 2000);
    draft.ingredients = article.ingredients.map((text) => ({ text }));
    draft.steps = article.steps;
    draft.notes = article.notes;
    draft.review.push(...article.review);
    draft.source.author = cleanText(page.meta.author ?? page.meta['article:author'], 120);
    return { draft, found: true, partial: false, photo: photoFrom(null, page, base) };
  }

  const title = cleanText(recipe.name ?? recipe.headline, 120);
  draft.title = title;
  if (!title) draft.review.push({ field: 'title', reason: 'missing' });
  draft.description = cleanText(recipe.description, 2000);
  const yieldInfo = servings(recipe.recipeYield ?? recipe.yield);
  draft.servings = yieldInfo.value;
  if (yieldInfo.range) draft.review.push({ field: 'servings', reason: 'range' });

  const prep = isoMinutes(recipe.prepTime);
  const cook = isoMinutes(recipe.cookTime);
  const total = isoMinutes(recipe.totalTime);
  // "PT00H00M" counts as nothing: prep 0 + cook 10 is still a 10-minute recipe.
  draft.totalMinutes = total ?? (prep !== null || cook !== null ? (prep ?? 0) + (cook ?? 0) : null);

  draft.ingredients = asArray(recipe.recipeIngredient ?? recipe.ingredients)
    .map((item) => cleanText(item, 300))
    .filter((text): text is string => Boolean(text))
    .slice(0, 200)
    .map((text) => ({ text }));
  let usedArticle = false;
  if (!draft.ingredients.length && article.ingredients.length) {
    draft.ingredients = article.ingredients.map((text) => ({ text }));
    usedArticle = true;
  }
  if (!draft.ingredients.length) draft.review.push({ field: 'ingredients', reason: 'missing' });

  draft.steps = steps(recipe.recipeInstructions).map((body) => ({ body, timerMinutes: null }));
  if (!draft.steps.length && article.steps.length) {
    draft.steps = article.steps;
    draft.review.push(...article.review);
    usedArticle = true;
  }
  if (!draft.steps.length) draft.review.push({ field: 'steps', reason: 'missing' });
  // The article's notes only come along when the recipe itself was read from the article.
  if (usedArticle) {
    draft.notes = article.notes;
    draft.description ??= cleanText(page.meta.description ?? page.meta['og:description'], 2000);
  }

  draft.source.author = personName(recipe.author) ?? cleanText(page.meta.author, 120);

  return {
    draft,
    found: true,
    partial: !draft.ingredients.length || !draft.steps.length,
    photo: photoFrom(recipe, page, base),
  };
}
