import { describe, expect, it } from 'vitest';
import { emptyImportDraft } from '@/domain/recipes/import/draft';
import { parseRecipeText } from '@/domain/recipes/import/text-parser';
import { applyImportDraft } from '@/features/recipes/import/apply-draft';
import {
  draftStatus,
  findUrl,
  linkHost,
  missingParts,
  readStoredForm,
} from '@/features/recipes/import/import-drafts';
import { toFormValues } from '@/features/recipes/recipe-form-schema';

const initial = toFormValues();

describe('retrying an import on a saved draft', () => {
  const first = {
    ...emptyImportDraft('url', null),
    title: 'Lentejas',
    servings: 4,
    ingredients: [{ text: '300 g de lentejas' }],
    steps: [{ body: 'Cocer.', timerMinutes: null }],
  };
  const afterFirst = applyImportDraft(initial, first, initial).values;

  it('refreshes what the person did not touch and keeps what they edited', () => {
    const edited = { ...afterFirst, title: 'Lentejas de la abuela' };
    const retry = {
      ...first,
      title: 'Lentejas estofadas',
      servings: 6,
      totalMinutes: 50,
      ingredients: [{ text: '300 g de lentejas' }, { text: '1 chorizo' }],
    };
    const { values, kept } = applyImportDraft(edited, retry, initial, afterFirst);
    expect(values.title).toBe('Lentejas de la abuela');
    expect(kept).toContain('title');
    expect(values.baseServings).toBe('6');
    expect(values.totalMinutes).toBe('50');
    // Replaced as a whole: no duplicated lines.
    expect(values.ingredients.map((r) => r.text)).toEqual(['300 g de lentejas', '1 chorizo']);
    expect(values.steps).toHaveLength(1);
  });

  it('keeps edited ingredient and step lists', () => {
    const edited = {
      ...afterFirst,
      ingredients: [...afterFirst.ingredients, { text: 'laurel', optional: false }],
    };
    const retry = { ...first, ingredients: [{ text: '400 g de lentejas' }] };
    const { values, kept } = applyImportDraft(edited, retry, initial, afterFirst);
    expect(values.ingredients.map((r) => r.text)).toEqual(['300 g de lentejas', 'laurel']);
    expect(kept).toContain('ingredients');
  });

  it('a retry that finds less never empties what was there', () => {
    const { values } = applyImportDraft(
      afterFirst,
      emptyImportDraft('url', null),
      initial,
      afterFirst,
    );
    expect(values).toEqual(afterFirst);
  });

  it('retrying the same import twice changes nothing', () => {
    const again = applyImportDraft(afterFirst, first, initial, afterFirst).values;
    expect(again).toEqual(afterFirst);
  });
});

describe('draft status', () => {
  it('a link without content is pending', () => {
    expect(draftStatus('url', { ...initial, sourceUrl: 'https://x.es' }, null)).toBe('pending');
    expect(draftStatus('url', null, null)).toBe('pending');
  });

  it('a failed extraction needs the person even with content', () => {
    const values = { ...initial, title: 'Sopa' };
    expect(draftStatus('url', values, 'unreachable')).toBe('attention');
  });

  it('is ready only with title, ingredients and steps', () => {
    const parsed = parseRecipeText(
      'Tortilla\n\nIngredientes:\n4 huevos\n2 patatas\n\nPreparación:\n1. Freír.\n2. Cuajar.',
      'text',
    );
    const values = applyImportDraft(initial, parsed, initial).values;
    expect(missingParts(values)).toEqual([]);
    expect(draftStatus('text', values, null)).toBe('ready');
    expect(draftStatus('text', { ...values, title: '' }, null)).toBe('attention');
    expect(missingParts({ ...values, steps: [], stepsPaste: '' })).toEqual(['steps']);
  });

  it('counts text still in the paste boxes', () => {
    const values = { ...initial, title: 'X', ingredientsPaste: '1 huevo', stepsPaste: 'Batir.' };
    expect(missingParts(values)).toEqual([]);
  });
});

describe('stored form', () => {
  it('reads what the app writes and ignores anything else', () => {
    const stored = { v: 1, values: initial, dismissed: ['tag:def:quick'], lastImport: null };
    expect(readStoredForm(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
    expect(readStoredForm({ v: 2, values: initial })).toBeNull();
    expect(readStoredForm({ v: 1, values: { ...initial, title: 'x'.repeat(500) } })).toBeNull();
    expect(readStoredForm(null)).toBeNull();
  });

  it('keeps the last import so the review and a retry survive a reload', () => {
    const draft = parseRecipeText(
      'Gazpacho\n\nIngredientes:\n1 kg de tomates\n\nPasos:\nTriturar.',
      'text',
    );
    const result = applyImportDraft(initial, draft, initial);
    const stored = {
      v: 1,
      values: result.values,
      dismissed: [],
      lastImport: {
        draft,
        before: initial,
        after: result.values,
        filled: result.filled,
        kept: result.kept,
      },
    };
    expect(readStoredForm(JSON.parse(JSON.stringify(stored)))?.lastImport?.draft.title).toBe(
      'Gazpacho',
    );
  });
});

describe('links', () => {
  it('finds the link inside a shared text', () => {
    expect(findUrl('Mira esta receta: https://www.recetas.es/tortilla?x=1.')).toBe(
      'https://www.recetas.es/tortilla?x=1',
    );
    expect(findUrl('(https://youtu.be/abc)')).toBe('https://youtu.be/abc');
    expect(findUrl('sin enlace')).toBeNull();
    expect(linkHost('https://www.tiktok.com/@a/video/1')).toBe('www.tiktok.com');
  });
});
