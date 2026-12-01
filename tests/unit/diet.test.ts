import { describe, expect, it } from 'vitest';
import { dietFacts, dietStatus, recipeDietVerdict } from '@/domain/classification';
import { dietVerdict } from '@/features/recipes/insights';

const facts = (...lines: string[]) => dietFacts(lines.map((text) => ({ text })));
const none = new Set<string>();

describe('diet restrictions', () => {
  it('eggs, dairy and honey make a recipe not vegan, but still vegetarian', () => {
    const tortilla = facts('4 huevos', '500 g de patatas', 'aceite de oliva', 'sal');
    expect(dietStatus(tortilla, 'vegan', none)).toMatchObject({
      status: 'incompatible',
      term: '4 huevos',
    });
    expect(dietStatus(tortilla, 'vegetarian', none).status).not.toBe('incompatible');
    expect(dietStatus(facts('2 cucharadas de miel'), 'vegan', none).status).toBe('incompatible');
    expect(dietStatus(facts('200 ml de leche'), 'vegan', none).status).toBe('incompatible');
  });

  it('meat and fish break vegetarian and vegan', () => {
    for (const line of ['200 g de pollo', '1 lata de atún']) {
      expect(dietStatus(facts(line), 'vegetarian', none).status).toBe('incompatible');
      expect(dietStatus(facts(line), 'vegan', none).status).toBe('incompatible');
    }
  });

  it('a confirmed tag makes it compatible, unless an ingredient contradicts it', () => {
    expect(dietStatus(facts('ingrediente misterioso'), 'vegan', new Set(['vegan'])).status).toBe(
      'compatible',
    );
    expect(dietStatus(facts('2 huevos'), 'vegan', new Set(['vegan'])).status).toBe('incompatible');
    expect(dietStatus(facts('lentejas'), 'vegetarian', new Set(['vegan'])).status).toBe(
      'compatible',
    );
  });

  it('known plant ingredients are only "likely", unknown ones stay unconfirmed', () => {
    expect(dietStatus(facts('300 g de lentejas', '1 zanahoria'), 'vegan', none).status).toBe(
      'likely',
    );
    expect(dietStatus(facts('lentejas', 'salsa secreta'), 'vegan', none)).toEqual({
      status: 'unknown',
      restriction: 'vegan',
    });
  });

  it('gluten-free and lactose-free are never inferred, only contradicted', () => {
    expect(dietStatus(facts('arroz', 'agua'), 'gluten_free', none).status).toBe('unknown');
    expect(dietStatus(facts('200 g de harina de trigo'), 'gluten_free', none).status).toBe(
      'incompatible',
    );
    expect(dietStatus(facts('leche sin lactosa'), 'lactose_free', none).status).not.toBe(
      'incompatible',
    );
  });

  it('optional ingredients do not make a recipe incompatible', () => {
    const f = dietFacts([{ text: 'garbanzos' }, { text: 'queso rallado', optional: true }]);
    expect(dietStatus(f, 'vegan', none).status).not.toBe('incompatible');
  });

  it('the overall verdict is the worst one and empty restrictions are compatible', () => {
    const f = facts('2 huevos', 'harina de trigo');
    expect(recipeDietVerdict(f, [], none).status).toBe('compatible');
    expect(recipeDietVerdict(f, ['vegetarian', 'vegan'], none)).toMatchObject({
      status: 'incompatible',
      restriction: 'vegan',
    });
  });

  it('reads the recipe tags and ingredient lines of a list summary', () => {
    const verdict = dietVerdict(
      {
        tagKeys: ['def:vegan', 'custom:x'],
        dietIngredients: [{ original_text: '1 huevo', name: 'huevo', optional: false }],
      },
      ['vegan'],
    );
    expect(verdict).toMatchObject({ status: 'incompatible', term: '1 huevo' });
  });
});
