/**
 * Narrated recipes (PRODUCT_SPEC §107.3): one run-on paragraph with no headings and often no
 * punctuation, as phone dictation returns it ("a esta receta la llamo … primero pico media
 * cebolla … luego echo un bote de garbanzos … y al final …").
 *
 * Rules only (0 €): the title comes from an explicit introduction ("la llamo", "se llama",
 * "voy a hacer"…), steps are cut at sequence words ("primero", "luego", "después", "al final")
 * and at "lo + verb" clauses ("y lo sofrío", "lo salteo todo"), and ingredients are the amount
 * phrases found inside the steps ("media cebolla", "una cucharada de aceite"). Anything unsure
 * is reported for review; nothing is invented.
 */

import { wordsToDigits } from '../spoken';

export interface NarrativeIngredient {
  text: string;
  /** The amount is not a measure we know ("un reto de sal y un poco"). */
  unclear: boolean;
}

export interface NarrativeRecipe {
  /** Null when the paragraph does not say what the recipe is called. */
  title: string | null;
  ingredients: NarrativeIngredient[];
  steps: string[];
}

/** "a esta receta la llamo X", "se llama X", "hoy voy a hacer X", "I call it X"… */
const TITLE_INTRO =
  /(?:^|[\s.,;:])(?:(?:a\s+)?esta\s+receta\s+)?(?:la|lo)\s+llamo|(?:^|[\s.,;:])(?:la\s+receta\s+)?se\s+llama|(?:^|[\s.,;:])(?:esta\s+es\s+(?:mi\s+receta\s+de|la\s+receta\s+de)?|hoy\s+(?:hago|hacemos|preparo|preparamos|cocino|cocinamos)|voy\s+a\s+(?:hacer|preparar|cocinar)|vamos\s+a\s+(?:hacer|preparar|cocinar)|receta\s+de|i\s+call\s+it|it'?s\s+called|today\s+i(?:'m|\s+am)\s+making|recipe\s+for)(?![\p{L}])/iu;

/** Where a narrated title stops: servings, the first step, punctuation or a new clause. */
const TITLE_END =
  /\s+(?:y\s+)?(?:da|dan|rinde|sirve|salen?)\s+para(?![\p{L}])|\s+para\s+\S+\s+(?:personas?|raciones|comensales)|\s+(?:y\s+)?(?:primero|empiezo|empezamos|lo\s+primero)(?![\p{L}])|\s+(?:and\s+)?(?:it\s+)?(?:serves|makes|first)(?![\p{L}])|\s+for\s+\S+\s+(?:people|servings)|[.,;:!?]|\s+(?:que|y)\s+(?:es|está|lleva)(?![\p{L}])/iu;

const SERVINGS_CLAUSE =
  /^\s*(?:y\s+|and\s+)?(?:(?:da|dan|rinde|sirve|salen?)\s+)?(?:para|it\s+serves|serves|makes|for)\s+\S+(?:\s+(?:personas?|raciones|comensales|people|servings))?/iu;

/** Sequence words that start a new step. */
const SEQUENCE =
  /\s*[,;]?\s*(?<![\p{L}])(?:y\s+)?(?:primero|lo\s+primero|luego|despu[eé]s|a\s+continuaci[oó]n|seguidamente|entonces|y\s+al\s+final|al\s+final|por\s+[uú]ltimo|finalmente|para\s+terminar|first|then|next|after\s+that|and\s+then|finally|at\s+the\s+end)(?![\p{L}])\s*,?\s*/iu;

/** "y lo sofrío", "lo salteo todo": a new action on what was just added. */
const PRONOUN_CLAUSE =
  /\s+(?=(?:y\s+)?lo\s+(?!que(?![\p{L}])|mejor(?![\p{L}])|m[aá]s(?![\p{L}])|dem[aá]s(?![\p{L}])|suficiente(?![\p{L}])|justo(?![\p{L}]))\p{L})/iu;

/**
 * "los salteo todo", "y las doro": "los/las" before a word that does not end in -s is a pronoun
 * with a verb ("los garbanzos", "las espinacas" are plural nouns and end in -s).
 */
const PLURAL_PRONOUN_CLAUSE =
  /(?<![\p{L}](?:de|del|con|en|a|al|por|todos|todas|unos|unas))\s+(?=(?:y\s+)?l[oa]s\s+\p{L}*[^s\P{L}](?![\p{L}]))/iu;

/**
 * Phone dictation often capitalises each sentence without adding a full stop ("… dos personas
 * Primero pico … Luego echo …"). A capitalised word after a lowercase one marks a new sentence.
 */
const CAPITAL_BOUNDARY = /(?<=\p{Ll})\s+(?=\p{Lu}\p{Ll})/gu;

/** "y cuando estén hechos…": a new step that keeps its first word. */
const WHEN_CLAUSE = /\s+(?=(?:y\s+)?(?:cuando|when)(?![\p{L}]))/iu;

/** Measures and containers that can follow "un/una" in a spoken amount. */
const MEASURES = new Set(
  [
    'g gr gramo gramos kg kilo kilos kilogramo kilogramos mg l litro litros ml mililitro mililitros cl dl',
    'cucharada cucharadas cucharadita cucharaditas cda cdas cdta cdtas taza tazas vaso vasos',
    'bote botes lata latas tarro tarros paquete paquetes sobre sobres brick bricks bolsa bolsas',
    'puñado puñados pizca pizcas pellizco chorro chorros chorrito chorritos diente dientes',
    'rodaja rodajas trozo trozos loncha lonchas rebanada rebanadas hoja hojas rama ramas ramita ramitas',
    'manojo manojos cabeza cabezas pieza piezas filete filetes cuarto cuartos tercio tercios',
    'cup cups tbsp tsp tablespoon tablespoons teaspoon teaspoons can cans pinch handful clove cloves',
    'slice slices piece pieces bunch splash dash oz lb',
  ]
    .join(' ')
    .split(' '),
);

/** Words after "un/una" that are not ingredients (utensils, time, manner). */
const NOT_INGREDIENT = new Set(
  [
    'sartén sarten olla cazo cazuela bol cuenco fuente bandeja horno plato recipiente tupper',
    'batidora molde rato momento minuto minutos segundo segundos hora horas vez veces',
    'hervor golpe poco poquito pelín',
    'pot bowl tray oven dish while minute minutes hour hours time bit little',
  ]
    .join(' ')
    .split(' '),
);

/** Words that end an ingredient phrase. */
const STOP = new Set(
  'y o durante en con hasta a al para que lo la le luego después despues todo mientras hasta and or for in with until to it then while'.split(
    ' ',
  ),
);
const FRACTION_AFTER_Y = /^(?:medio|media|cuarto)$/i;

const capitalise = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const clean = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.]+|[\s,;:]+$/g, '')
    .trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean);

function startsAmount(
  word: string,
  next: string | undefined,
  afterNext: string | undefined,
  english: boolean,
): boolean {
  const lower = word.toLowerCase();
  if (/^\d|^[½⅓⅔¼¾]/.test(lower)) return true;
  if (/^(?:medio|media|half)$/.test(lower)) return true;
  if (/^(?:unos|unas|about|around)$/.test(lower)) return /^\d/.test(wordsToDigits(next ?? ''));
  // "a" is a Spanish preposition too ("a cocer"): only an article in English text.
  if (/^(?:an?)$/.test(lower)) {
    return (
      english &&
      next !== undefined &&
      (MEASURES.has(next.toLowerCase()) || afterNext === 'of' || /^\p{L}/u.test(next))
    );
  }
  return /^\d/.test(wordsToDigits(lower)) && !/^\d/.test(lower) && lower !== 'mil';
}

/** Ingredients often said without an amount ("añade sal", "sal al gusto"). */
const BARE =
  /(?<![\p{L}])(?<!(?<![\p{L}])(?:de|of)\s)(sal|pimienta|or[eé]gano|perejil|salt|pepper)(?:\s+(al\s+gusto|to\s+taste))?(?![\p{L}])/giu;

/** Amount phrases and bare ingredients inside one step, in the order they are said. */
function amountsIn(step: string, english: boolean): NarrativeIngredient[] {
  const list = words(step);
  const starts = [...step.matchAll(/\S+/g)].map((m) => m.index);
  const found: (NarrativeIngredient & { at: number })[] = [];
  let i = 0;
  while (i < list.length) {
    const word = list[i] ?? '';
    const previous = (list[i - 1] ?? '').toLowerCase();
    if (
      previous === 'de' ||
      previous === 'of' ||
      !startsAmount(word, list[i + 1], list[i + 2]?.toLowerCase(), english)
    ) {
      i += 1;
      continue;
    }
    // Collect until a stop word ("y" before "media/medio" belongs to the amount).
    let j = i + 1;
    while (j < list.length) {
      const w = (list[j] ?? '').toLowerCase().replace(/[.,;:]$/, '');
      if (STOP.has(w) && !(w === 'y' && FRACTION_AFTER_Y.test(list[j + 1] ?? ''))) break;
      j += 1;
      if (/[.,;:]$/.test(list[j - 1] ?? '')) break;
    }
    const phrase = list.slice(i, j).map((w) => w.replace(/[.,;:]$/, ''));
    const head = (phrase[1] ?? '').toLowerCase();
    const i0 = i;
    i = j;
    const qualifier = /^(?:poco|poquito|pel[ií]n|bit|little)$/i.test(head);
    if (qualifier && /^(?:de|of)$/i.test(phrase[2] ?? '')) {
      found.push({ text: phrase.join(' '), unclear: false, at: starts[i0] ?? 0 });
      continue;
    }
    if (phrase.length < 2 || NOT_INGREDIENT.has(head)) {
      // "un poco", "y un poco": a qualifier of the previous ingredient.
      const last = found[found.length - 1];
      if (last && qualifier) {
        last.text = `${last.text} y ${phrase.join(' ')}`;
        last.unclear = true;
      }
      continue;
    }
    // "un bote de garbanzos que son unos 400 g escurridos": same ingredient, two references.
    const rest = list.slice(j).join(' ');
    const same =
      /^que\s+(?:son|es|ser[aá]n|equivalen\s+a|vienen\s+a\s+ser)\s+(.+?)(?=\s+(?:y|o|lo|con|en|durante)\s|[.,;:]|$)/i.exec(
        rest,
      );
    let text = phrase.join(' ');
    if (same?.[1]) {
      text = `${text} (${same[1].trim()})`;
      i = j + words(same[0]).length;
    }
    const article = /^(?:un|una|uno|an?)$/i.test(phrase[0] ?? '');
    const hasDe = /^(?:de|of)$/i.test(phrase[2] ?? '');
    const unclear = article && hasDe && !MEASURES.has(head);
    found.push({ text, unclear, at: starts[i0] ?? 0 });
  }
  for (const match of step.matchAll(BARE)) {
    const word = (match[1] ?? '').toLowerCase();
    if (found.some((f) => new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, 'iu').test(f.text)))
      continue;
    found.push({ text: clean(match[0]), unclear: false, at: match.index });
  }
  return found.sort((a, b) => a.at - b.at).map(({ text, unclear }) => ({ text, unclear }));
}

function splitSteps(body: string): string[] {
  const out: string[] = [];
  for (const sentence of body.split(/(?<=[.!?;])\s+/)) {
    for (const part of sentence.split(SEQUENCE)) {
      const clauses = part
        .split(PRONOUN_CLAUSE)
        .flatMap((c) => c.split(PLURAL_PRONOUN_CLAUSE))
        .flatMap((c) => c.split(WHEN_CLAUSE));
      for (const clause of clauses) {
        const step = clean(clause.replace(/^(?:y|and)\s+/i, ''));
        if (words(step).length >= 2) out.push(step);
      }
    }
  }
  return out;
}

/** True when the text looks like one narrated paragraph rather than a written recipe. */
export function looksNarrated(text: string): boolean {
  const lines = text.split('\n').filter((l) => l.trim());
  return lines.length <= 2 && words(text).length >= 12;
}

export function parseNarrative(paragraph: string): NarrativeRecipe {
  const text = paragraph.replace(/\s+/g, ' ').trim();
  let title: string | null = null;
  let body = text;

  const intro = TITLE_INTRO.exec(text);
  if (intro) {
    const after = text.slice(intro.index + intro[0].length);
    const end = TITLE_END.exec(after);
    const candidate = clean(end ? after.slice(0, end.index) : '');
    if (candidate && words(candidate).length <= 10) {
      title = capitalise(candidate);
      body = end ? after.slice(end.index) : '';
    }
  }
  body = body.replace(SERVINGS_CLAUSE, ' ').replace(CAPITAL_BOUNDARY, '; ');

  const steps = splitSteps(body);
  const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
  const english =
    count(/(?<![\p{L}])(?:the|and|of|with|then|it)(?![\p{L}])/giu) >
    count(/(?<![\p{L}])(?:de|el|la|y|con|luego|lo)(?![\p{L}])/giu);
  const ingredients = steps.flatMap((step) => amountsIn(step, english));
  return { title, ingredients, steps: steps.map(capitalise) };
}
