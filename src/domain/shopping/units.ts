/**
 * Unit families for the shopping list (PRODUCT_SPEC §10.1, §10.2). Pure, no I/O.
 *
 * Amounts are only added together inside the same family: mass with mass (stored in grams),
 * volume with volume (stored in millilitres), plain units with plain units, and any other unit
 * (cucharada, lata, diente…) only with exactly the same unit. Mass is never turned into volume,
 * and containers are never assumed to be the same size.
 */

export type UnitFamily = 'mass' | 'volume' | 'count' | 'other';

export interface CanonicalUnit {
  family: UnitFamily;
  /** Stored unit: 'g', 'ml', null (plain units) or the singular form of any other unit. */
  unit: string | null;
  /** Multiply a quantity in the original unit by this to get the stored unit. */
  factor: number;
}

const MASS: Record<string, number> = {
  mg: 0.001,
  g: 1,
  gr: 1,
  grs: 1,
  gramo: 1,
  gramos: 1,
  kg: 1000,
  kilo: 1000,
  kilos: 1000,
  oz: 28.3495,
  lb: 453.592,
};

const VOLUME: Record<string, number> = {
  ml: 1,
  cl: 10,
  dl: 100,
  l: 1000,
  litro: 1000,
  litros: 1000,
};

const PLAIN = new Set(['u', 'ud', 'uds', 'unidad', 'unidades', 'unit', 'units', 'pieza', 'piezas']);

/** Other units, written however the recipe wrote them, reduced to one singular form. */
const OTHER: Record<string, string> = {
  cda: 'cucharada',
  cdas: 'cucharada',
  cucharadas: 'cucharada',
  cdta: 'cucharadita',
  cdtas: 'cucharadita',
  cucharaditas: 'cucharadita',
  tazas: 'taza',
  vasos: 'vaso',
  pizcas: 'pizca',
  dientes: 'diente',
  latas: 'lata',
  sobres: 'sobre',
  rebanadas: 'rebanada',
  lonchas: 'loncha',
  puñados: 'puñado',
  manojos: 'manojo',
  chorros: 'chorro',
  chorritos: 'chorrito',
  ramitas: 'ramita',
  botes: 'bote',
  paquetes: 'paquete',
  cups: 'cup',
  cloves: 'clove',
  cans: 'can',
  slices: 'slice',
};

const PLURAL: Record<string, string> = {};
for (const [alias, singular] of Object.entries(OTHER)) {
  if (alias.startsWith(singular)) PLURAL[singular] = alias; // skips abbreviations ("cdas")
}

/** "diente" → "dientes" when the amount isn't one; symbols ("g", "ml") never change. */
export function unitLabel(unit: string, quantity: number): string {
  return quantity === 1 ? unit : (PLURAL[unit] ?? unit);
}

export function canonicalUnit(unit: string | null | undefined): CanonicalUnit {
  const key = (unit ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!key || PLAIN.has(key)) return { family: 'count', unit: null, factor: 1 };
  const mass = MASS[key];
  if (mass !== undefined) return { family: 'mass', unit: 'g', factor: mass };
  const volume = VOLUME[key];
  if (volume !== undefined) return { family: 'volume', unit: 'ml', factor: volume };
  return { family: 'other', unit: OTHER[key] ?? key, factor: 1 };
}

/** Rounds to the precision the database keeps (numeric(12,3)). */
export function roundAmount(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * The unit to show: grams from 1000 become kilograms and millilitres from 1000 become litres
 * (500 g + 1 kg = 1,5 kg, §10.1). Other units are shown as stored.
 */
export function displayAmount(
  quantity: number,
  unit: string | null,
): { quantity: number; unit: string | null } {
  if (unit === 'g' && quantity >= 1000) return { quantity: quantity / 1000, unit: 'kg' };
  if (unit === 'ml' && quantity >= 1000) return { quantity: quantity / 1000, unit: 'l' };
  return { quantity, unit };
}
