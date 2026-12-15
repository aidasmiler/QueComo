import { describe, expect, it } from 'vitest';
import {
  addDays,
  defaultShoppingRange,
  parseIsoDate,
  startOfWeek,
  weekDays,
} from '@/domain/planner/week';
import { guessCategory } from '@/domain/shopping/categories';
import {
  entriesInRange,
  generateShoppingItems,
  type PlanEntryForShopping,
  type RecipeForShopping,
} from '@/domain/shopping/generate';
import { itemNotice } from '@/domain/shopping/items';
import { normaliseName } from '@/domain/shopping/names';
import { canonicalUnit, displayAmount } from '@/domain/shopping/units';

describe('week', () => {
  it('starts weeks on Monday, also from a Sunday and across months and years', () => {
    expect(startOfWeek('2026-12-10')).toBe('2026-12-07');
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
    expect(startOfWeek('2026-12-14')).toBe('2026-12-14');
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('keeps calendar days across daylight saving changes', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-30', 2)).toBe('2027-11-01');
  });

  it('rejects impossible dates', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('hoy')).toBeNull();
  });

  it('suggests buying from today to Sunday, or the whole week if it has not started', () => {
    expect(defaultShoppingRange('2026-12-07', '2026-12-10')).toEqual({
      from: '2026-12-10',
      to: '2026-12-13',
    });
    expect(defaultShoppingRange('2026-12-14', '2026-12-10')).toEqual({
      from: '2026-12-14',
      to: '2026-12-20',
    });
  });
});

describe('names and units', () => {
  it('matches singular and plural, never similar products', () => {
    expect(normaliseName('Cebollas')).toBe(normaliseName('cebolla'));
    expect(normaliseName('tomates')).toBe(normaliseName('Tomate'));
    expect(normaliseName('limones')).toBe(normaliseName('limón'));
    expect(normaliseName('judías verdes')).toBe(normaliseName('judía verde'));
    expect(normaliseName('nueces')).toBe(normaliseName('nuez'));
    expect(normaliseName('Cebolla (grande), picada')).toBe(normaliseName('cebolla'));
    expect(normaliseName('arroz')).toBe('arroz');
    expect(normaliseName('Sal al gusto')).toBe('sal');
    expect(normaliseName('pimienta c.s.')).toBe('pimienta');
    expect(normaliseName('tomate triturado')).not.toBe(normaliseName('tomate'));
    expect(normaliseName('leche de avena')).not.toBe(normaliseName('leche de vaca'));
  });

  it('groups units by family without converting between families', () => {
    expect(canonicalUnit('kg')).toEqual({ family: 'mass', unit: 'g', factor: 1000 });
    expect(canonicalUnit('cl')).toEqual({ family: 'volume', unit: 'ml', factor: 10 });
    expect(canonicalUnit(null)).toEqual({ family: 'count', unit: null, factor: 1 });
    expect(canonicalUnit('cdas')).toEqual({ family: 'other', unit: 'cucharada', factor: 1 });
    expect(canonicalUnit('taza').unit).not.toBe(canonicalUnit('g').unit);
    expect(displayAmount(1500, 'g')).toEqual({ quantity: 1.5, unit: 'kg' });
    expect(displayAmount(750, 'ml')).toEqual({ quantity: 750, unit: 'ml' });
  });

  it('guesses the supermarket section', () => {
    expect(guessCategory('Cebollas')).toBe('produce');
    expect(guessCategory('pechuga de pollo')).toBe('meat_fish');
    expect(guessCategory('huevos')).toBe('dairy_eggs');
    expect(guessCategory('tomate triturado')).toBe('pantry');
    expect(guessCategory('leche de coco')).toBe('pantry');
    expect(guessCategory('garbanzos cocidos')).toBe('grains_legumes');
    expect(guessCategory('aceite de oliva')).toBe('pantry');
    expect(guessCategory('guisantes congelados')).toBe('frozen');
    expect(guessCategory('pasta de dientes')).toBe('household');
    expect(guessCategory('algo raro')).toBe('other');
  });
});

const recipe = (
  id: string,
  base: number,
  ingredients: [
    string,
    number | null,
    string | null,
    { optional?: boolean; scalable?: boolean }?,
  ][],
): RecipeForShopping => ({
  id,
  title: `Receta ${id}`,
  base_servings: base,
  ingredients: ingredients.map(([name, quantity, unit, flags]) => ({
    name,
    original_text: `${quantity ?? ''} ${unit ?? ''} ${name}`.trim(),
    quantity,
    unit,
    scalable: flags?.scalable ?? quantity !== null,
    optional: flags?.optional ?? false,
  })),
});
const entry = (
  id: string,
  recipeId: string | null,
  servings: number | null,
  date = '2026-12-14',
  kind = 'recipe',
): PlanEntryForShopping => ({
  id,
  kind,
  recipe_id: recipeId,
  title: id,
  plan_date: date,
  meal_slot: 'lunch',
  servings,
});

describe('generateShoppingItems (§10.1 examples)', () => {
  const recipes = new Map([
    [
      'a',
      recipe('a', 2, [
        ['arroz', 200, 'g'],
        ['patatas', 500, 'g'],
        ['cebolla', 1, null],
        ['tomates', 2, null],
        ['harina', 200, 'g'],
        ['leche de vaca', 200, 'ml'],
        ['tomate fresco', 1, null],
        ['sal al gusto', null, null],
        ['perejil', 1, 'ramita', { optional: true }],
      ]),
    ],
    [
      'b',
      recipe('b', 2, [
        ['arroz', 300, 'g'],
        ['patatas', 1, 'kg'],
        ['cebollas', 2, null],
        ['tomate', 400, 'g'],
        ['harina', 1, 'taza'],
        ['leche de avena', 200, 'ml'],
        ['tomate triturado', 1, 'lata'],
        ['sal', 5, 'g'],
      ]),
    ],
  ]);
  const result = generateShoppingItems(
    [entry('e1', 'a', 2), entry('e2', 'b', 2), entry('e3', null, null, '2026-12-15', 'text')],
    recipes,
  );
  const byKey = new Map(result.items.map((item) => [item.merge_key, item]));

  it('adds amounts of the same ingredient and unit family', () => {
    expect(byKey.get('arroz|g')?.quantity).toBe(500);
    expect(byKey.get('patata|g')?.quantity).toBe(1500);
    expect(byKey.get('cebolla|u')).toMatchObject({ quantity: 3, name: 'Cebollas' });
  });

  it('keeps apart what must not be merged', () => {
    expect(byKey.get('tomate|u')?.quantity).toBe(2);
    expect(byKey.get('tomate|g')?.quantity).toBe(400);
    expect(byKey.get('harina|g')?.quantity).toBe(200);
    expect(byKey.get('harina|x:taza')?.quantity).toBe(1);
    expect(byKey.has('leche de vaca|ml')).toBe(true);
    expect(byKey.has('leche de avena|ml')).toBe(true);
    expect(byKey.has('tomate fresco|u')).toBe(true);
    expect(byKey.has('tomate triturado|x:lata')).toBe(true);
  });

  it('folds "sal al gusto" into the salt with an amount and skips optional ingredients', () => {
    expect(byKey.has('sal|q')).toBe(false);
    expect(byKey.get('sal|g')?.sources).toHaveLength(2);
    expect(result.skippedOptional).toBe(1);
  });

  it('keeps the origin of every amount', () => {
    expect(byKey.get('arroz|g')?.sources.map((s) => [s.entry_id, s.quantity])).toEqual([
      ['e1', 200],
      ['e2', 300],
    ]);
  });

  it('scales to the planned servings and ignores free text', () => {
    const scaled = generateShoppingItems([entry('e1', 'a', 3)], recipes);
    expect(scaled.items.find((i) => i.merge_key === 'arroz|g')?.quantity).toBe(300);
    expect(scaled.items.find((i) => i.merge_key === 'cebolla|u')?.quantity).toBe(1.5);
    expect(
      generateShoppingItems([entry('t', null, null, '2026-12-14', 'text')], recipes).items,
    ).toEqual([]);
  });

  it('is deterministic (regenerating gives the same items)', () => {
    const again = generateShoppingItems(
      [entry('e3', null, null, '2026-12-15', 'text'), entry('e2', 'b', 2), entry('e1', 'a', 2)],
      recipes,
    );
    expect(again).toEqual(result);
  });

  it('reports planned recipes that were deleted', () => {
    const gone = generateShoppingItems([entry('x', null, 2)], recipes);
    expect(gone.missingRecipes.map((e) => e.id)).toEqual(['x']);
  });

  it('filters entries by range and exclusions', () => {
    const entries = [entry('a', 'a', 2, '2026-12-13'), entry('b', 'a', 2, '2026-12-14')];
    expect(entriesInRange(entries, '2026-12-14', '2026-12-20').map((e) => e.id)).toEqual(['b']);
    expect(entriesInRange(entries, '2026-12-01', '2026-12-20', new Set(['a']))).toHaveLength(1);
  });
});

describe('itemNotice (§10.3)', () => {
  const base = {
    origin: 'generated',
    merge_key: 'arroz|g',
    status: 'pending',
    edited: false,
    quantity: 400,
    unit: 'g',
    generated_quantity: 400,
    sources: [{}],
  };
  it('says nothing for an item in step with the menu', () => {
    expect(itemNotice(base)).toBeNull();
    expect(itemNotice({ ...base, origin: 'manual', merge_key: null, sources: [] })).toBeNull();
  });
  it('shows what is missing when a bought item now needs more', () => {
    expect(itemNotice({ ...base, status: 'bought', generated_quantity: 600 })).toEqual({
      kind: 'missing',
      quantity: 200,
      unit: 'g',
    });
    expect(
      itemNotice({ ...base, status: 'bought', quantity: 0.5, unit: 'kg', generated_quantity: 600 }),
    ).toEqual({ kind: 'missing', quantity: 100, unit: 'g' });
  });
  it('flags hand-edited amounts that differ from the menu, and items no longer in it', () => {
    expect(itemNotice({ ...base, edited: true, quantity: 1, unit: 'kg' })).toEqual({
      kind: 'menu_differs',
      quantity: 400,
      unit: 'g',
    });
    expect(itemNotice({ ...base, edited: true, unit: 'taza' })).toBeNull();
    expect(itemNotice({ ...base, status: 'bought', sources: [] })).toEqual({
      kind: 'not_in_menu',
    });
  });
});

describe('unitLabel', () => {
  it('pluralises counted units but never symbols', async () => {
    const { unitLabel } = await import('@/domain/shopping/units');
    expect(unitLabel('diente', 4)).toBe('dientes');
    expect(unitLabel('cucharada', 1)).toBe('cucharada');
    expect(unitLabel('cucharada', 1.5)).toBe('cucharadas');
    expect(unitLabel('g', 700)).toBe('g');
  });
});
