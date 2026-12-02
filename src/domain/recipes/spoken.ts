/**
 * Spoken and written-out amounts and durations (PRODUCT_SPEC §107.3): "media cebolla",
 * "dos cucharadas y media", "un cuarto de kilo", "durante diez minutos", "hora y media"...
 * Pure rules, Spanish and English. Nothing here guesses: an expression we cannot read with
 * certainty is left as written, and approximate ones ("unos", "un par", ranges) say so.
 */

const SMALL: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  dieciséis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veintiun: 21,
  veintiún: 21,
  veintiuno: 21,
  veintiuna: 21,
  veintidos: 22,
  veintidós: 22,
  veintitres: 23,
  veintitrés: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintiséis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  veinte: 20,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

const THOUSAND = new Set(['mil', 'thousand']);

type Kind = 'small' | 'tens' | 'hundreds' | 'hundred' | 'thousand';

function kindOf(word: string): Kind | null {
  if (word in SMALL) return 'small';
  if (word in TENS) return 'tens';
  if (word in HUNDREDS) return 'hundreds';
  if (word === 'hundred') return 'hundred';
  if (THOUSAND.has(word)) return 'thousand';
  return null;
}

const PIECE = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;

/**
 * Replaces written-out whole numbers with digits: "doscientos cincuenta" → "250",
 * "treinta y cinco" → "35", "twenty-five" → "25", "una" → "1". Everything else is kept.
 */
export function wordsToDigits(text: string): string {
  const pieces = text.match(PIECE) ?? [];
  let out = '';
  let i = 0;
  while (i < pieces.length) {
    const piece = pieces[i] ?? '';
    const first = kindOf(piece.toLowerCase());
    if (!first || first === 'hundred' || (first === 'thousand' && piece.toLowerCase() !== 'mil')) {
      out += piece;
      i += 1;
      continue;
    }
    let total = 0;
    let current = 0;
    let last: Kind | null = null;
    let end = i;
    let j = i;
    while (j < pieces.length) {
      const word = (pieces[j] ?? '').toLowerCase();
      const kind = kindOf(word);
      if (!kind) break;
      const ok =
        last === null ||
        (kind === 'small' && (last === 'tens' || last === 'hundreds' || last === 'thousand')) ||
        (kind === 'tens' && (last === 'hundreds' || last === 'thousand' || last === 'hundred')) ||
        (kind === 'hundreds' && last === 'thousand') ||
        (kind === 'hundred' && last === 'small') ||
        (kind === 'small' && last === 'hundred') ||
        (kind === 'thousand' && last !== 'thousand');
      if (!ok) break;
      if (kind === 'small' && last === 'tens' && (SMALL[word] ?? 10) >= 10) break;
      if (kind === 'small' || kind === 'tens') current += SMALL[word] ?? TENS[word] ?? 0;
      else if (kind === 'hundreds') current += HUNDREDS[word] ?? 0;
      else if (kind === 'hundred') current = (current || 1) * 100;
      else {
        total += (current || 1) * 1000;
        current = 0;
      }
      last = kind;
      end = j;
      // Look past the separator: " ", "-" and the "y"/"and" that joins tens and units.
      const sep = pieces[j + 1] ?? '';
      const next = (pieces[j + 2] ?? '').toLowerCase();
      if (/^\s+$|^-$/.test(sep) && kindOf(next)) {
        j += 2;
        continue;
      }
      const joined = (pieces[j + 4] ?? '').toLowerCase();
      if (
        /^\s+$/.test(sep) &&
        (next === 'y' || next === 'and') &&
        /^\s+$/.test(pieces[j + 3] ?? '') &&
        ((last === 'tens' && kindOf(joined) === 'small' && (SMALL[joined] ?? 10) < 10) ||
          (next === 'and' &&
            last === 'hundred' &&
            (kindOf(joined) === 'small' || kindOf(joined) === 'tens')))
      ) {
        j += 4;
        continue;
      }
      break;
    }
    out += String(total + current);
    i = end + 1;
  }
  return out;
}

const APPROX_PREFIX =
  /^(?:unos|unas|aproximadamente|aprox\.?|alrededor\s+de|m[aá]s\s+o\s+menos|about|around|approximately|approx\.?|roughly)\s+/i;
const STARTS_WITH_AMOUNT = /^(?:\d|[½⅓⅔¼¾⅕⅛])/;

export interface SpokenAmount {
  /** The line with its leading amount written in digits ("½ cebolla", "2.5 cucharadas de aceite"). */
  text: string;
  /** "unos 200 g", "un par de", ranges: the number is a reading, not an exact amount. */
  approximate: boolean;
}

/**
 * Rewrites the amount at the start of an ingredient line in digits so the regular parser can read
 * it. Only the leading amount changes; the rest of the line is untouched.
 */
export function normaliseSpokenAmount(line: string): SpokenAmount {
  let text = line.trim().replace(/\s+/g, ' ');
  let approximate = false;

  const prefix = APPROX_PREFIX.exec(text);
  if (prefix) {
    const rest = wordsToDigits(text.slice(prefix[0].length));
    if (STARTS_WITH_AMOUNT.test(rest) || /^(?:medi[oa]|half)\b/i.test(rest)) {
      text = rest;
      approximate = true;
    }
  }

  const rules: [RegExp, string, boolean][] = [
    [/^(?:un\s+par\s+de|a\s+couple\s+of)\s+/i, '2 ', true],
    [/^(?:un|una|a|one)\s+(?:cuarto|quarter)\s+(?:de|of)\s+(?:an?\s+)?/i, '¼ ', false],
    [/^(?:tres|three)\s+(?:cuartos|quarters)\s+(?:de|of)\s+(?:an?\s+)?/i, '¾ ', false],
    [/^(?:un|una|a|one)\s+(?:tercio|third)\s+(?:de|of)\s+(?:an?\s+)?/i, '⅓ ', false],
    [/^(?:dos|two)\s+(?:tercios|thirds)\s+(?:de|of)\s+(?:an?\s+)?/i, '⅔ ', false],
    [/^(?:medi[oa]|half\s+an?|half|a\s+half)\s+/i, '½ ', false],
    [/^(?:an?)\s+(?=\p{L})/iu, '1 ', false],
  ];
  for (const [pattern, replacement, approx] of rules) {
    if (pattern.test(text)) {
      // "a pinch of", "a little": never an amount.
      if (replacement === '1 ' && /^an?\s+(?:pinch|little|bit|few|dash|splash)\b/i.test(text)) {
        break;
      }
      text = text.replace(pattern, replacement);
      approximate ||= approx;
      break;
    }
  }

  if (!STARTS_WITH_AMOUNT.test(text)) {
    const digits = wordsToDigits(text);
    const leading = /^\d+/.exec(digits);
    // Only accept the conversion when it happened at the start of the line.
    if (leading && !/^\d/.test(text)) text = digits;
  }

  // "2 y media cucharadas", "2 cucharadas y media de aceite", "1 kilo y medio de harina".
  const half = String.raw`(?:y\s+medi[oa]|and\s+a\s+half)`;
  const quarter = String.raw`(?:y\s+(?:un\s+)?cuarto|and\s+a\s+quarter)`;
  const addFraction = (base: string, extra: number) =>
    String(Number(base.replace(',', '.')) + extra);
  for (const [fraction, extra] of [
    [half, 0.5],
    [quarter, 0.25],
  ] as const) {
    const before = new RegExp(String.raw`^(\d+(?:[.,]\d+)?)\s+${fraction}\s+(?:de\s+|of\s+)?`, 'i');
    const after = new RegExp(
      String.raw`^(\d+(?:[.,]\d+)?)\s+(\p{L}+)\s+${fraction}(?![\p{L}])\s*((?:de|of)\s+)?`,
      'iu',
    );
    const b = before.exec(text);
    if (b) {
      text = `${addFraction(b[1] ?? '0', extra)} ${text.slice(b[0].length)}`;
      break;
    }
    const a = after.exec(text);
    if (a) {
      text = `${addFraction(a[1] ?? '0', extra)} ${a[2]} ${a[3] ?? ''}${text.slice(a[0].length)}`;
      break;
    }
  }

  // "¼ de kilo de carne" → "¼ kilo de carne": the regular parser expects the unit next.
  text = text.replace(/^([\d.,]+|[½⅓⅔¼¾⅕⅛])\s+(?:de|of)\s+/i, '$1 ');
  return { text, approximate };
}

export interface Duration {
  minutes: number;
  /** "unos diez minutos", "10-15 min": a reading, not an exact time. */
  approximate: boolean;
  /** A range ("entre 10 y 15 minutos"): `minutes` holds the upper bound. */
  range: boolean;
  /** Position and length in the text as passed to `findDurations` (after `wordsToDigits`). */
  index: number;
  length: number;
}

const N = String.raw`\d+(?:[.,]\d+)?`;
const H = String.raw`(?:horas?|hrs?|hours?|h)`;
const M = String.raw`(?:minutos?|mins?|minutes?|min\.?)`;
const END = String.raw`(?![\p{L}\d])`;
const DURATION = new RegExp(
  [
    String.raw`(?<range>(?<r1>${N})\s*(?:-|–|a|y|o|to|or|and)\s*(?<r2>${N})\s*(?<rangeUnit>${M}|${H})${END})`,
    String.raw`(?<halfHour>media\s+hora|half\s+an\s+hour)${END}`,
    String.raw`(?<quarters>(?<q>\d+)\s+cuartos?\s+de\s+hora|(?:an?\s+)?quarter\s+of\s+an\s+hour)${END}`,
    String.raw`(?<hours>(?<h>${N})\s*${H}(?![\p{L}])(?:\s*(?:y|and)?\s*(?:(?<hmin>\d{1,2})\s*(?:${M}${END})?|(?<hhalf>medi[ao]|a\s+half)${END}))?)`,
    String.raw`(?<hourHalf>(?:una\s+)?hora\s+y\s+media|an\s+hour\s+and\s+a\s+half)${END}`,
    String.raw`(?<mins>(?<m>${N})\s*${M}${END})`,
  ].join('|'),
  'giu',
);
const APPROX_BEFORE =
  /(?:unos|unas|aproximadamente|aprox\.?|alrededor\s+de|m[aá]s\s+o\s+menos|about|around|approximately|approx\.?|roughly|entre|between)\s*$/i;

const num = (s: string | undefined) => Number((s ?? '0').replace(',', '.'));

/** Every explicit duration in `text` (number words are read too). */
export function findDurations(text: string): Duration[] {
  const source = wordsToDigits(text);
  const out: Duration[] = [];
  for (const match of source.matchAll(DURATION)) {
    const g = match.groups ?? {};
    const index = match.index;
    if (index > 0 && /[\p{L}\d.,]/u.test(source[index - 1] ?? '')) continue;
    let minutes: number;
    let range = false;
    if (g.range) {
      const unit = g.rangeUnit ?? '';
      minutes = num(g.r2) * (/^h/i.test(unit) ? 60 : 1);
      range = true;
    } else if (g.halfHour) minutes = 30;
    else if (g.quarters) minutes = g.q ? num(g.q) * 15 : 15;
    else if (g.hours) {
      minutes = num(g.h) * 60;
      if (g.hmin) minutes += num(g.hmin);
      if (g.hhalf) minutes += 30;
    } else if (g.hourHalf) minutes = 90;
    else minutes = num(g.m);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    const approximate = range || APPROX_BEFORE.test(source.slice(Math.max(0, index - 24), index));
    out.push({
      minutes: Math.round(minutes),
      approximate,
      range,
      index,
      length: match[0].length,
    });
  }
  return out;
}
