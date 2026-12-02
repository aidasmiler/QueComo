/**
 * Rules-based recipe text parser (PRODUCT_SPEC §107.3). Turns free text, pasted or dictated, into
 * the common draft: title, description, servings, ingredients, steps, explicit times, difficulty,
 * storage notes, source and author. No AI and no network: headings, regular expressions and small
 * dictionaries. It never invents data; whatever it cannot place stays in the description, and the
 * original text is kept for the review.
 */

import { splitSteps } from '../paste';
import { normaliseSourceUrl } from '../source-url';
import { findDurations, normaliseSpokenAmount, wordsToDigits } from '../spoken';
import { parseIngredientLine } from '../quantity';
import { looksNarrated, parseNarrative } from './narrative';
import {
  emptyImportDraft,
  type DraftDifficulty,
  type DraftIngredient,
  type DraftStep,
  type ImportMethod,
  type RecipeImportDraft,
  type ReviewItem,
} from './draft';

/** Turns text into a common draft. Other parsers (e.g. an AI provider) can replace this one. */
export interface RecipeTextParser {
  parse(text: string, method: ImportMethod): RecipeImportDraft;
}

export const MAX_IMPORT_TEXT = 30000;
const MAX_ITEMS = 100;

type Section = 'ingredients' | 'steps' | 'notes' | 'storage' | 'utensils';

const SECTION_WORDS: [Section, string][] = [
  ['ingredients', String.raw`ingredientes|ingredients|lo que necesitas|you(?:'ll| will) need`],
  [
    'steps',
    String.raw`modo de preparaci[oó]n|preparaci[oó]n|elaboraci[oó]n|instrucciones|procedimiento|pasos|method|instructions|directions|steps|preparation`,
  ],
  ['storage', String.raw`conservaci[oó]n|c[oó]mo conservar(?:la|lo)?|storage|how to store`],
  ['notes', String.raw`notas|nota|consejos|trucos|notes|tips`],
  ['utensils', String.raw`utensilios|equipment|equipo|tools`],
];
const ANY_SECTION = SECTION_WORDS.map(([, words]) => words).join('|');
const DECORATION = String.raw`[#*_>•·\-–\s\p{Extended_Pictographic}️]*`;
const HEADING_LINE = new RegExp(
  String.raw`^${DECORATION}(${ANY_SECTION})(?![\p{L}])\s*(\([^)]*\))?\s*[:：]?\s*(.*)$`,
  'iu',
);
/** A heading in the middle of a dictated sentence ("…personas ingredientes cuatro patatas…"). */
const INLINE_HEADING = new RegExp(
  String.raw`(?<![\p{L}])(?<!(?:de|del|of|los|las|the)\s)(${ANY_SECTION})(?![\p{L}])\s*[:：]?`,
  'giu',
);

/** Spoken commands that mean "new line" while dictating. */
const DICTATION_BREAK =
  /\s*(?<![\p{L}])(?:nueva l[ií]nea|punto y aparte|siguiente ingrediente|siguiente paso|otro ingrediente|new line|new paragraph|next ingredient|next step)(?![\p{L}])[.,]?\s*/giu;

const sectionOf = (word: string): Section =>
  SECTION_WORDS.find(([, words]) => new RegExp(`^(?:${words})$`, 'iu').test(word))?.[0] ?? 'notes';

interface Block {
  section: Section | 'head';
  heading: string;
  lines: string[];
}

const capitalise = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const tidy = (s: string) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.\-–•·*]+|[\s,;:\-–]+$/g, '')
    .trim();

// --- Numbers written as digits or words ----------------------------------------------------------

const WORDY_NUMBER = String.raw`(?:\d+(?:[.,]\d+)?|[\p{L}]+(?:[\s-]+(?:y\s+|and\s+)?[\p{L}]+)?)`;

function readNumber(text: string | undefined): number | null {
  if (!text) return null;
  const digits = wordsToDigits(text.trim()).replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(digits) ? Number(digits) : null;
}

const PEOPLE = String.raw`(?:personas?|raciones|porciones|comensales|people|persons|servings|portions)`;
const SERVINGS_PATTERNS = [
  new RegExp(
    String.raw`(?:para|for)\s+(?<a>\d+|\p{L}+)\s*(?:-|–|a|o|to|or)\s*(?<b>\d+|\p{L}+)\s+${PEOPLE}(?![\p{L}])`,
    'iu',
  ),
  new RegExp(String.raw`(?:para|for)\s+(?<a>${WORDY_NUMBER})\s+${PEOPLE}(?![\p{L}])`, 'iu'),
  new RegExp(
    String.raw`(?:raciones|porciones|comensales|servings|serves|rinde|yields?)\s*[:：]?\s*(?<a>${WORDY_NUMBER})(?![\p{L}\d])`,
    'iu',
  ),
  new RegExp(
    String.raw`(?<![\p{L}])(?<a>\d+|\p{L}+)\s+(?:raciones|porciones|servings|portions)(?![\p{L}])`,
    'iu',
  ),
];

interface Extracted<T> {
  value: T;
  rest: string;
  approximate: boolean;
}

function extractServings(line: string): Extracted<number> | null {
  for (const pattern of SERVINGS_PATTERNS) {
    const match = pattern.exec(line);
    if (!match?.groups) continue;
    // "Para dos o tres personas": several readings, the lower one is kept and marked.
    let a = readNumber(match.groups.a);
    const b = readNumber(match.groups.b);
    // "veinte y dos" could swallow the next word; retry with the first word only.
    if (a === null && match.groups.a) a = readNumber(match.groups.a.split(/\s+/)[0]);
    if (a === null || a < 0.5 || a > 100) continue;
    return {
      value: a,
      rest: line.slice(0, match.index) + line.slice(match.index + match[0].length),
      approximate: b !== null,
    };
  }
  return null;
}

const TIME_LABELS: ['totalMinutes' | 'activeMinutes' | 'passiveMinutes', string][] = [
  ['totalMinutes', String.raw`tiempo total|total time|total|list[oa] en|ready in`],
  ['activeMinutes', String.raw`tiempo activo|active time|hands-on time`],
  [
    'passiveMinutes',
    String.raw`tiempo pasivo|tiempo de reposo|reposo|passive time|resting time|rest time`,
  ],
];
const TIME_UNIT = String.raw`(?:minutos?|mins?\.?|minutes?|horas?|hours?|hrs?|h)(?![\p{L}])`;

function extractTime(line: string, labels: string): Extracted<number> | null {
  const pattern = new RegExp(
    String.raw`(?<![\p{L}])(?:${labels})(?![\p{L}])\s*[:：]?\s*(.{0,40}?${TIME_UNIT}(?:\s*(?:y|and)?\s*(?:medi[ao]|a\s+half|\d+\s*(?:minutos?|min\.?|minutes?)|\p{L}+\s+minutos?))?)`,
    'iu',
  );
  const match = pattern.exec(line);
  if (!match) return null;
  const durations = findDurations(match[1] ?? '');
  const first = durations[0];
  if (!first) return null;
  return {
    value: first.minutes,
    rest: line.slice(0, match.index) + line.slice(match.index + match[0].length),
    approximate: first.approximate,
  };
}

const DIFFICULTY: Record<string, DraftDifficulty> = {
  fácil: 'easy',
  facil: 'easy',
  baja: 'easy',
  sencilla: 'easy',
  easy: 'easy',
  media: 'medium',
  intermedia: 'medium',
  medium: 'medium',
  difícil: 'hard',
  dificil: 'hard',
  alta: 'hard',
  hard: 'hard',
};

function extractDifficulty(line: string): Extracted<DraftDifficulty> | null {
  const match = /(?<![\p{L}])(?:dificultad|difficulty)\s*[:：]?\s*(\p{L}+)/iu.exec(line);
  const value = match ? DIFFICULTY[(match[1] ?? '').toLowerCase()] : undefined;
  if (!match || !value) return null;
  return {
    value,
    rest: line.slice(0, match.index) + line.slice(match.index + match[0].length),
    approximate: false,
  };
}

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+/i;
const AUTHOR_LINE =
  /^(?:autor|autora|author|fuente|source|receta de|recipe by|v[ií]a|by)\s*[:：]\s*(.+)$|^(?:receta de|recipe by|v[ií]a|by)\s+(@[\w.]+)\s*$/iu;

// --- Ingredients ----------------------------------------------------------------------------------

const AMOUNT_START = new RegExp(
  String.raw`^(?:\d|[½⅓⅔¼¾]|medi[oa]$|unos$|unas$|half$|${['un', 'una', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'doce', 'quince', 'veinte', 'cien', 'doscientos', 'doscientas', 'trescientos', 'trescientas', 'cuatrocientos', 'quinientos', 'quinientas', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twelve', 'a', 'an'].join('$|')}$)`,
  'iu',
);
/** Ingredients usually said without an amount: they start a new item too. */
const BARE_INGREDIENT = /^(?:sal|pimienta|aceite|agua|perejil|salt|pepper|oil|water)$/i;
const JOINERS = new Set([
  'de',
  'del',
  'y',
  'o',
  'of',
  'and',
  'or',
  'cada',
  'a',
  'an',
  'por',
  'per',
]);

/** "cuatro patatas tres huevos media cebolla" → one item per amount (dictation without pauses). */
function splitBySpokenAmounts(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const items: string[][] = [];
  for (const [i, word] of words.entries()) {
    const previous = (words[i - 1] ?? '').toLowerCase();
    const startsItem =
      i > 0 &&
      (AMOUNT_START.test(word) || BARE_INGREDIENT.test(word)) &&
      !JOINERS.has(previous) &&
      !AMOUNT_START.test(previous) &&
      !/^(?:a|an)$/i.test(word);
    if (i === 0 || startsItem) items.push([word]);
    else items[items.length - 1]?.push(word);
  }
  return items.map((w) => w.join(' '));
}

function splitIngredientText(
  lines: string[],
  dictated: boolean,
): { text: string; merged: boolean }[] {
  const out: { text: string; merged: boolean }[] = [];
  for (const raw of lines) {
    const line = raw.replace(/^\s*(?:[-•*·–]|\d{1,2}[.)])\s+/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s*;\s*|,(?!\d)\s*/).filter((p) => p.trim());
    for (const [i, part] of parts.entries()) {
      // "sal y pimienta" at the end of a list, or "… y dos huevos": two ingredients.
      const pieces = part.split(/\s+(?:y|and|e)\s+(?!medi[oa]\b|cuarto\b|a half\b|a quarter\b)/i);
      const isLast = i === parts.length - 1 && parts.length > 1;
      const split =
        pieces.length > 1 &&
        (isLast || pieces.slice(1).every((p) => AMOUNT_START.test(p.split(/\s+/)[0] ?? '')));
      for (const piece of split ? pieces : [part]) {
        const pieceText = tidy(piece);
        if (!pieceText) continue;
        const spoken =
          dictated && parts.length === 1 && pieceText.split(/\s+/).length > 4
            ? splitBySpokenAmounts(pieceText)
            : [pieceText];
        for (const item of spoken) {
          const text = tidy(item).replace(/\.+$/, '');
          if (!text) continue;
          const merged = spoken.length > 1 && text.split(/\s+/).length > 5;
          out.push({ text, merged });
        }
      }
    }
  }
  return out.slice(0, MAX_ITEMS);
}

// --- Steps ----------------------------------------------------------------------------------------

const CONNECTOR =
  /\s+(?=(?:luego|despu[eé]s|a continuaci[oó]n|seguidamente|por [uú]ltimo|finalmente|then|next|after that|finally)(?![\p{L}]))/iu;

const LEADING_CONNECTOR =
  /^(?:luego|despu[eé]s|a continuaci[oó]n|seguidamente|por [uú]ltimo|finalmente|then|next|after that|finally)(?![\p{L}])[,\s]*/iu;

function splitStepText(lines: string[]): string[] {
  const text = lines.join('\n').trim();
  if (!text) return [];
  if (lines.filter((l) => l.trim()).length > 1) return splitSteps(text);
  // One long line: inline numbering, then sentences, then spoken connectors.
  const inline = text.replace(/\s+(?=\d{1,2}[.)]\s)/g, '\n');
  if (inline.includes('\n')) return splitSteps(inline);
  const sentences = text.split(/(?<=[.!?])\s+(?=[\p{Lu}¿¡\d])/u);
  if (sentences.length > 1) return sentences.map(tidy).filter(Boolean);
  return text.split(CONNECTOR).map(tidy).filter(Boolean);
}

// --- Storage notes --------------------------------------------------------------------------------

const FREEZE = /congel|freez/i;
const REHEAT = /recalent|calentar en|reheat|warm (?:it )?up/i;
const STORAGE =
  /se conserva|conservar|cons[eé]rval|gu[aá]rdal|nevera|frigor[ií]fico|tupper|herm[eé]tic|fridge|refrigerat|airtight|keeps? (?:for|up to|well)/i;

type NoteKind = 'freezingNotes' | 'reheatingNotes' | 'storageNotes';
function storageKind(sentence: string): NoteKind | null {
  if (FREEZE.test(sentence)) return 'freezingNotes';
  if (REHEAT.test(sentence)) return 'reheatingNotes';
  if (STORAGE.test(sentence)) return 'storageNotes';
  return null;
}

const sentencesOf = (line: string) =>
  line
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

// --- Parser ---------------------------------------------------------------------------------------

function toBlocks(text: string): Block[] {
  let lines = text.split('\n');
  const hasHeadingLine = lines.some((line) => HEADING_LINE.test(line));
  if (!hasHeadingLine) {
    // Dictated or run-on text: put each heading on its own line.
    const withBreaks = text.replace(INLINE_HEADING, (match: string) => `\n${match.trim()}\n`);
    lines = withBreaks.split('\n');
  }
  const blocks: Block[] = [{ section: 'head', heading: '', lines: [] }];
  for (const line of lines) {
    const heading = HEADING_LINE.exec(line);
    const isHeading =
      heading !== null &&
      // A heading line is short or ends with a colon ("Preparación: …" counts, prose does not).
      (line.trim().length <= 40 || /[:：]/.test(line) || !hasHeadingLine);
    if (heading && isHeading) {
      const word = heading[1] ?? '';
      const rest = [heading[2] ?? '', heading[3] ?? ''].join(' ').trim();
      blocks.push({ section: sectionOf(word), heading: word, lines: rest ? [rest] : [] });
    } else {
      blocks[blocks.length - 1]?.lines.push(line);
    }
  }
  return blocks;
}

function looksLikeIngredient(line: string): boolean {
  const text = line.replace(/^\s*[-•*·–]\s*/, '').trim();
  if (!text) return false;
  if (parseIngredientLine(text).quantity !== null) return true;
  if (/^\s*[-•*·–]/.test(line) && text.length <= 60) return true;
  return text.length <= 40 && !/[.!?]$/.test(text) && text.split(/\s+/).length <= 6;
}

export function parseRecipeText(input: string, method: ImportMethod): RecipeImportDraft {
  const original = input.slice(0, MAX_IMPORT_TEXT);
  const draft = emptyImportDraft(method, original);
  const review: ReviewItem[] = [];
  const dictated = method === 'dictation';
  let narrative: ReturnType<typeof parseNarrative> | null = null;

  let text = original.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  text = text.replace(DICTATION_BREAK, '\n');
  const blocks = toBlocks(text);

  // 1. Metadata lines anywhere outside the steps: source, author, servings, times, difficulty.
  const description: string[] = [];
  const notes: string[] = [];
  const notesBy: Record<NoteKind, string[]> = {
    storageNotes: [],
    freezingNotes: [],
    reheatingNotes: [],
  };
  const extract = (line: string): string => {
    let rest = line;
    const url = URL_PATTERN.exec(rest);
    if (url && !draft.source.url) {
      const normalised = normaliseSourceUrl(url[0].replace(/[).,;]+$/, ''));
      if (
        normalised &&
        rest
          .replace(url[0], '')
          .replace(/^[^:]*:/, '')
          .trim().length <= 3
      ) {
        draft.source.url = normalised;
        rest = rest
          .replace(url[0], '')
          .replace(/^\s*(?:fuente|source|enlace|link|url)\s*[:：]?\s*$/i, '');
      }
    }
    const author = AUTHOR_LINE.exec(rest.trim());
    if (author && !draft.source.author) {
      const value = tidy(author[1] ?? author[2] ?? '');
      if (value && value.length <= 120 && !URL_PATTERN.test(value)) {
        draft.source.author = value;
        return '';
      }
    }
    if (draft.servings === null) {
      const found = extractServings(rest);
      if (found) {
        draft.servings = found.value;
        if (found.approximate) review.push({ field: 'servings', reason: 'range' });
        rest = found.rest;
      }
    }
    for (const [field, labels] of TIME_LABELS) {
      if (draft[field] !== null) continue;
      const found = extractTime(rest, labels);
      if (found) {
        draft[field] = found.value;
        if (found.approximate) review.push({ field, reason: 'approximate' });
        rest = found.rest;
      }
    }
    if (draft.difficulty === null) {
      const found = extractDifficulty(rest);
      if (found) {
        draft.difficulty = found.value;
        rest = found.rest;
      }
    }
    return /[\p{L}\d]/u.test(rest) ? rest.replace(/\s+/g, ' ').trim() : '';
  };

  const head = blocks[0]?.lines.map(extract).filter(Boolean) ?? [];
  let ingredientLines: string[] = [];
  let stepLines: string[] = [];
  for (const block of blocks.slice(1)) {
    if (block.section === 'ingredients') {
      ingredientLines.push(...block.lines.map(extract).filter(Boolean));
    } else if (block.section === 'steps') {
      stepLines.push(...block.lines);
    } else if (block.section === 'storage') {
      for (const line of block.lines.map(extract).filter(Boolean)) {
        for (const sentence of sentencesOf(line)) {
          notesBy[storageKind(sentence) ?? 'storageNotes'].push(sentence);
        }
      }
    } else if (block.section === 'utensils') {
      const items = block.lines.map(tidy).filter(Boolean).join(', ');
      if (items) description.push(`${capitalise(block.heading)}: ${items}.`);
    } else {
      notes.push(...block.lines.map(extract).filter(Boolean));
    }
  }

  // 2. Title: the first line, or the first sentence of a dictated recipe.
  let headLines = head;
  if (headLines.length > 0) {
    let first = (headLines[0] ?? '').replace(/^(?:t[ií]tulo|title|nombre|name)\s*[:：]\s*/i, '');
    let rest = headLines.slice(1);
    const sentences = first.split(/(?<=[.!?])\s+/);
    if (sentences.length > 1 && (sentences[0] ?? '').length <= 100) {
      first = sentences[0] ?? '';
      rest = [sentences.slice(1).join(' '), ...rest];
    }
    if (dictated) first = first.replace(/^(?:receta\s+(?:de|del)|recipe\s+for)\s+/i, '');
    first = tidy(first.replace(/[.!]+$/, ''));
    if (first.length > 100) {
      const words = first.split(/\s+/);
      rest = [words.slice(8).join(' '), ...rest];
      first = words.slice(0, 8).join(' ');
      review.push({ field: 'title', reason: 'guessed' });
    }
    if (first) draft.title = capitalise(first).slice(0, 120);
    headLines = rest.filter((l) => /[\p{L}\d]/u.test(l));
  }

  // 3. No headings at all: find the run of ingredient-looking lines between title and steps.
  const hasSections = blocks.length > 1;
  let narrated = false;
  if (!hasSections && headLines.length > 0) {
    const lines = headLines;
    let start = -1;
    let end = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (!looksLikeIngredient(lines[i] ?? '')) continue;
      let j = i;
      while (j + 1 < lines.length && looksLikeIngredient(lines[j + 1] ?? '')) j += 1;
      if (j > i) {
        start = i;
        end = j;
        break;
      }
    }
    const paragraph = (blocks[0]?.lines ?? []).join(' ');
    if (start >= 0) {
      description.push(...lines.slice(0, start));
      ingredientLines = lines.slice(start, end + 1);
      stepLines = lines.slice(end + 1);
    } else if (looksNarrated(paragraph)) {
      narrated = true;
    } else {
      description.push(...lines);
    }
  } else if (!hasSections && head.length === 1 && looksNarrated(head[0] ?? '')) {
    narrated = true;
  } else {
    description.push(...headLines);
  }

  // 3b. A narrated paragraph (dictation without pauses or punctuation): its own rules.
  if (narrated) {
    const paragraph = (blocks[0]?.lines ?? []).join(' ').replace(/\s+/g, ' ').trim();
    let story = parseNarrative(paragraph);
    // No amounts and a single "step": it is not a recipe we can read. Keep it as description.
    if (!story.ingredients.length && story.steps.length <= 1) {
      description.push(paragraph);
      story = { ...story, steps: [] };
    }
    const kept = review.filter((item) => item.field !== 'title');
    review.length = 0;
    review.push(...kept);
    draft.title = story.title ? story.title.slice(0, 120) : null;
    if (!story.title) review.push({ field: 'title', reason: 'missing' });
    for (const [index, item] of story.ingredients.slice(0, MAX_ITEMS).entries()) {
      if (item.unclear) review.push({ field: 'ingredients', reason: 'unclear', index });
    }
    if (story.steps.length) review.push({ field: 'steps', reason: 'guessed' });
    // Required parts still missing are reported below with the usual notes.
    narrative = story;
  }

  // 4. Storage sentences found in the description or notes go to their own fields.
  const keep = (lines: string[]) =>
    lines.flatMap(sentencesOf).filter((sentence) => {
      const kind = storageKind(sentence);
      if (kind) notesBy[kind].push(sentence);
      return kind === null;
    });
  const descriptionText = keep(description).join('\n').trim();
  const notesText = keep(notes).join('\n').trim();
  draft.description = descriptionText ? descriptionText.slice(0, 2000) : null;
  draft.notes = notesText ? notesText.slice(0, 4000) : null;
  for (const kind of ['storageNotes', 'freezingNotes', 'reheatingNotes'] as const) {
    const joined = notesBy[kind].join(' ').trim();
    draft[kind] = joined ? joined.slice(0, 1000) : null;
  }

  // 5. Ingredients.
  const ingredients: DraftIngredient[] = [];
  const ingredientItems = narrative
    ? narrative.ingredients.map((item) => ({ text: item.text, merged: false }))
    : splitIngredientText(ingredientLines, dictated);
  for (const [index, item] of ingredientItems.slice(0, MAX_ITEMS).entries()) {
    const text = item.text.slice(0, 300);
    ingredients.push({ text });
    const spoken = normaliseSpokenAmount(text);
    if (item.merged) review.push({ field: 'ingredients', reason: 'merged', index });
    else if (spoken.approximate)
      review.push({ field: 'ingredients', reason: 'approximate', index });
  }
  draft.ingredients = ingredients;
  if (!ingredients.length) review.push({ field: 'ingredients', reason: 'missing' });

  // 6. Steps, with a timer when the step names exactly one explicit time.
  const steps: DraftStep[] = [];
  const stepTexts = narrative ? narrative.steps : splitStepText(stepLines);
  for (const [index, body] of stepTexts.slice(0, MAX_ITEMS).entries()) {
    const spoken = dictated ? body.replace(LEADING_CONNECTOR, '') : body;
    const clean = capitalise(spoken || body).slice(0, 4000);
    const durations = findDurations(clean);
    const only = durations.length === 1 ? durations[0] : undefined;
    const timer = only && !only.range && only.minutes <= 10000 ? only.minutes : null;
    steps.push({ body: clean, timerMinutes: timer });
    if (only?.range) review.push({ field: 'steps', reason: 'range', index });
    else if (only?.approximate) review.push({ field: 'steps', reason: 'approximate', index });
  }
  draft.steps = steps;
  if (!steps.length) review.push({ field: 'steps', reason: 'missing' });

  draft.review = review;
  return draft;
}

export const rulesTextParser: RecipeTextParser = { parse: parseRecipeText };
