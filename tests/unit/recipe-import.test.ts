import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRecipeText } from '@/domain/recipes/import/text-parser';
import { parseIngredientLine } from '@/domain/recipes/quantity';
import { findDurations, normaliseSpokenAmount, wordsToDigits } from '@/domain/recipes/spoken';
import { applyImportDraft } from '@/features/recipes/import/apply-draft';
import { webSpeechProvider, type SpeechErrorCode } from '@/features/recipes/import/speech';
import { toFormValues } from '@/features/recipes/recipe-form-schema';

describe('wordsToDigits', () => {
  it('reads Spanish and English whole numbers', () => {
    expect(wordsToDigits('treinta y cinco minutos')).toBe('35 minutos');
    expect(wordsToDigits('doscientos cincuenta gramos')).toBe('250 gramos');
    expect(wordsToDigits('dos mil quinientos')).toBe('2500');
    expect(wordsToDigits('twenty-five, one hundred and fifty')).toBe('25, 150');
    // Two separate amounts joined by "y" stay separate.
    expect(wordsToDigits('un huevo y dos claras')).toBe('1 huevo y 2 claras');
  });
});

describe('spoken ingredient amounts', () => {
  it.each([
    ['media cebolla', 0.5, null, 'cebolla'],
    ['un cuarto de kilo de carne picada', 0.25, 'kg', 'carne picada'],
    ['dos cucharadas y media de aceite', 2.5, 'cucharadas', 'aceite'],
    ['2 cucharadas y media de azúcar', 2.5, 'cucharadas', 'azúcar'],
    ['un par de dientes de ajo', 2, 'dientes', 'ajo'],
    ['1 kilo y medio de patatas', 1.5, 'kg', 'patatas'],
    ['tres cuartos de litro de leche', 0.75, 'l', 'leche'],
    ['400 gramos de arroz', 400, 'g', 'arroz'],
    ['una cebolla', 1, null, 'cebolla'],
    ['two and a half cups of flour', 2.5, 'cups', 'flour'],
    ['half an onion', 0.5, null, 'onion'],
  ])('%s', (line, quantity, unit, name) => {
    const parsed = parseIngredientLine(line);
    expect(parsed).toMatchObject({ quantity, unit, name, scalable: true });
    // The stored text is what the person wrote or said.
    expect(parsed.originalText).toBe(line);
  });

  it('does not turn vague amounts into exact ones', () => {
    expect(parseIngredientLine('sal al gusto')).toMatchObject({ quantity: null, scalable: false });
    expect(parseIngredientLine('a pinch of salt')).toMatchObject({ quantity: null });
    expect(parseIngredientLine('unas patatas')).toMatchObject({ quantity: null });
    expect(parseIngredientLine('un poco de perejil')).toMatchObject({ scalable: false });
  });

  it('marks approximate readings', () => {
    expect(normaliseSpokenAmount('unos 200 g de queso')).toEqual({
      text: '200 g de queso',
      approximate: true,
    });
    expect(normaliseSpokenAmount('un par de huevos').approximate).toBe(true);
    expect(normaliseSpokenAmount('2 huevos').approximate).toBe(false);
  });
});

describe('findDurations', () => {
  const read = (text: string) =>
    findDurations(text).map((d) => [d.minutes, d.approximate, d.range]);
  it.each([
    ['durante diez minutos', [[10, false, false]]],
    ['una hora y media', [[90, false, false]]],
    ['media hora', [[30, false, false]]],
    ['1 h 30 min', [[90, false, false]]],
    ['1h30', [[90, false, false]]],
    ['un cuarto de hora', [[15, false, false]]],
    ['for twenty minutes', [[20, false, false]]],
    ['an hour and a half', [[90, false, false]]],
    ['unos 20 minutos', [[20, true, false]]],
    ['entre 10 y 15 minutos', [[15, true, true]]],
    ['10-15 min', [[15, true, true]]],
    ['4 huevos', []],
  ])('%s', (text, expected) => {
    expect(read(text)).toEqual(expected);
  });
});

describe('parseRecipeText', () => {
  it('reads a structured pasted recipe', () => {
    const draft = parseRecipeText(
      [
        'Tortilla de patatas',
        '',
        'Una receta clásica de la abuela.',
        'Raciones: 4',
        'Tiempo total: 45 minutos',
        'Dificultad: fácil',
        '',
        'Ingredientes:',
        '- 4 patatas',
        '- 6 huevos',
        '- media cebolla',
        '- Sal al gusto',
        '',
        'Preparación:',
        '1. Pela y corta las patatas en láminas finas.',
        '2. Fríelas a fuego medio durante 20 minutos.',
        '3. Cuaja la tortilla unos 3 minutos por cada lado.',
        '',
        'Conservación: Se conserva 2 días en la nevera. No se recomienda congelar.',
        'Fuente: https://example.com/tortilla',
      ].join('\n'),
      'text',
    );
    expect(draft).toMatchObject({
      title: 'Tortilla de patatas',
      description: 'Una receta clásica de la abuela.',
      servings: 4,
      totalMinutes: 45,
      difficulty: 'easy',
      storageNotes: 'Se conserva 2 días en la nevera.',
      freezingNotes: 'No se recomienda congelar.',
      source: { method: 'text', url: 'https://example.com/tortilla' },
    });
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      '4 patatas',
      '6 huevos',
      'media cebolla',
      'Sal al gusto',
    ]);
    expect(draft.steps).toEqual([
      { body: 'Pela y corta las patatas en láminas finas.', timerMinutes: null },
      { body: 'Fríelas a fuego medio durante 20 minutos.', timerMinutes: 20 },
      { body: 'Cuaja la tortilla unos 3 minutos por cada lado.', timerMinutes: 3 },
    ]);
    expect(draft.review).toEqual([{ field: 'steps', reason: 'approximate', index: 2 }]);
    expect(draft.source.originalText).toContain('Tortilla de patatas');
  });

  it('reads a dictated recipe without punctuation', () => {
    const draft = parseRecipeText(
      'receta de lentejas con chorizo para cuatro personas tiempo total cuarenta minutos ' +
        'ingredientes trescientos gramos de lentejas un chorizo una zanahoria media cebolla ' +
        'dos dientes de ajo sal al gusto preparación pon las lentejas en remojo luego sofríe ' +
        'la verdura durante diez minutos después añade las lentejas y cuece una hora y media',
      'dictation',
    );
    expect(draft.title).toBe('Lentejas con chorizo');
    expect(draft.servings).toBe(4);
    expect(draft.totalMinutes).toBe(40);
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      'trescientos gramos de lentejas',
      'un chorizo',
      'una zanahoria',
      'media cebolla',
      'dos dientes de ajo',
      'sal al gusto',
    ]);
    expect(draft.steps).toEqual([
      { body: 'Pon las lentejas en remojo', timerMinutes: null },
      { body: 'Sofríe la verdura durante diez minutos', timerMinutes: 10 },
      { body: 'Añade las lentejas y cuece una hora y media', timerMinutes: 90 },
    ]);
  });

  it('understands spoken line breaks', () => {
    const draft = parseRecipeText(
      'sopa de ajo ingredientes dos dientes de ajo nueva línea pan duro nueva línea un litro ' +
        'de caldo preparación dora el ajo siguiente paso añade el pan y el caldo',
      'dictation',
    );
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      'dos dientes de ajo',
      'pan duro',
      'un litro de caldo',
    ]);
    expect(draft.steps.map((s) => s.body)).toEqual(['Dora el ajo', 'Añade el pan y el caldo']);
  });

  it('finds ingredients and steps without headings', () => {
    const draft = parseRecipeText(
      'Pasta con tomate\n200 g de macarrones\n1 lata de tomate triturado\nQueso rallado\n' +
        'Cuece la pasta durante 10 minutos.\nMezcla con el tomate caliente y sirve con queso.',
      'text',
    );
    expect(draft.title).toBe('Pasta con tomate');
    expect(draft.ingredients).toHaveLength(3);
    expect(draft.steps.map((s) => s.timerMinutes)).toEqual([10, null]);
  });

  it('reads English, commas, ranges and approximations', () => {
    const draft = parseRecipeText(
      'Banana bread. Serves 8. Ingredients: 3 ripe bananas, two and a half cups of flour, ' +
        'a couple of eggs, salt and sugar. Method: Mash the bananas. Mix everything. ' +
        'Bake for 50-60 minutes.',
      'text',
    );
    expect(draft.title).toBe('Banana bread');
    expect(draft.description).toBeNull();
    expect(draft.servings).toBe(8);
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      '3 ripe bananas',
      'two and a half cups of flour',
      'a couple of eggs',
      'salt',
      'sugar',
    ]);
    // A range is not turned into a single timer.
    expect(draft.steps[2]).toEqual({ body: 'Bake for 50-60 minutes.', timerMinutes: null });
    expect(draft.review).toEqual([
      { field: 'ingredients', reason: 'approximate', index: 2 },
      { field: 'steps', reason: 'range', index: 2 },
    ]);
  });

  it('keeps what it cannot place and says what is missing', () => {
    const draft = parseRecipeText(
      'Algo rico que hacía mi madre los domingos con lo que sobraba de la semana',
      'dictation',
    );
    // An unsure title is left for the person instead of copying the paragraph.
    expect(draft.title).toBeNull();
    expect(draft.description).toBe(
      'Algo rico que hacía mi madre los domingos con lo que sobraba de la semana',
    );
    expect(draft.ingredients).toEqual([]);
    expect(draft.steps).toEqual([]);
    expect(draft.review).toEqual([
      { field: 'title', reason: 'missing' },
      { field: 'ingredients', reason: 'missing' },
      { field: 'steps', reason: 'missing' },
    ]);
  });

  it('marks a servings range and keeps the lower value', () => {
    const draft = parseRecipeText(
      'Gazpacho\nPara 4-6 personas\nIngredientes:\n1 kg de tomates',
      'text',
    );
    expect(draft.servings).toBe(4);
    expect(draft.review).toContainEqual({ field: 'servings', reason: 'range' });
  });
});

describe('applyImportDraft', () => {
  const draft = parseRecipeText(
    'Tortilla\nPara 2 personas\nIngredientes:\n2 huevos\n1 patata\nPreparación:\nFríe la patata.\nCuaja el huevo.',
    'text',
  );

  it('fills an empty form', () => {
    const initial = toFormValues();
    const { values, filled, kept } = applyImportDraft(initial, draft, initial);
    expect(values.title).toBe('Tortilla');
    expect(values.baseServings).toBe('2');
    expect(values.ingredients).toEqual([
      { text: '2 huevos', optional: false },
      { text: '1 patata', optional: false },
    ]);
    expect(values.steps).toEqual([
      { body: 'Fríe la patata.', timer: '' },
      { body: 'Cuaja el huevo.', timer: '' },
    ]);
    expect(filled).toEqual(['title', 'servings', 'ingredients', 'steps']);
    expect(kept).toEqual([]);
  });

  it('never overwrites what the person already wrote', () => {
    const initial = toFormValues();
    const current = {
      ...initial,
      title: 'Mi tortilla',
      ingredientsPaste: '3 huevos',
    };
    const { values, filled, kept } = applyImportDraft(current, draft, initial);
    expect(values.title).toBe('Mi tortilla');
    expect(values.ingredientsPaste).toBe('3 huevos');
    expect(values.ingredients).toEqual([]);
    expect(values.steps).toHaveLength(2);
    expect(filled).toEqual(['servings', 'steps']);
    expect(kept).toEqual(['title', 'ingredients']);
  });
});

describe('webSpeechProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  class FakeRecognition {
    static last: FakeRecognition | null = null;
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((event: unknown) => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    started = 0;
    constructor() {
      FakeRecognition.last = this;
    }
    start() {
      this.started += 1;
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onend?.();
    }
  }

  const result = (transcript: string, isFinal: boolean) =>
    Object.assign([{ transcript }], { isFinal });

  it('is unsupported when the browser has no recognition', () => {
    expect(webSpeechProvider.isSupported()).toBe(false);
    const errors: SpeechErrorCode[] = [];
    const onEnd = vi.fn();
    webSpeechProvider.start('es-ES', { onResult: vi.fn(), onError: (c) => errors.push(c), onEnd });
    expect(errors).toEqual(['unavailable']);
    expect(onEnd).toHaveBeenCalled();
  });

  it('passes interim and final text and stops when asked', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    expect(webSpeechProvider.isSupported()).toBe(true);
    const onResult = vi.fn();
    const onEnd = vi.fn();
    const session = webSpeechProvider.start('es-ES', { onResult, onError: vi.fn(), onEnd });
    const recognition = FakeRecognition.last!;
    expect(recognition.lang).toBe('es-ES');
    expect(recognition.interimResults).toBe(true);
    recognition.onresult?.({ resultIndex: 0, results: [result('dos huevos', false)] });
    recognition.onresult?.({ resultIndex: 0, results: [result('dos huevos ', true)] });
    expect(onResult).toHaveBeenNthCalledWith(1, '', 'dos huevos');
    expect(onResult).toHaveBeenNthCalledWith(2, 'dos huevos', '');
    session.stop();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('reports a denied microphone and does not restart', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    const errors: SpeechErrorCode[] = [];
    const onEnd = vi.fn();
    webSpeechProvider.start('es-ES', { onResult: vi.fn(), onError: (c) => errors.push(c), onEnd });
    const recognition = FakeRecognition.last!;
    recognition.onerror?.({ error: 'not-allowed' });
    recognition.onend?.();
    expect(errors).toEqual(['notAllowed']);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(FakeRecognition.last).toBe(recognition);
  });

  it('keeps listening after the browser ends a phrase until the person stops', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    const onEnd = vi.fn();
    const session = webSpeechProvider.start('en-GB', {
      onResult: vi.fn(),
      onError: vi.fn(),
      onEnd,
    });
    const first = FakeRecognition.last!;
    first.onend?.();
    expect(FakeRecognition.last).not.toBe(first);
    expect(FakeRecognition.last?.started).toBe(1);
    expect(onEnd).not.toHaveBeenCalled();
    session.stop();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe('narrated recipes (real iPhone dictation, 2026-12-02)', () => {
  // Second iPhone test: capitalised sentences without full stops, "Los salte" (plural pronoun).
  const SECOND =
    'A esta receta la llamo garbanzos salteados con espinacas y da para dos personas Primero pico media cebolla y dos dientes de ajo y lo sofrío en la sartén con una cucharada de aceite de oliva durante cinco minutos Luego echo un bote de garbanzos cocidos que son unos 400 g escurridos y un puñado de espinacas Los salte todo tres minutos más Al final le pongo sal y un chorrito de limón';
  const SECOND_STEPS = [
    { body: 'Pico media cebolla y dos dientes de ajo', timerMinutes: null },
    {
      body: 'Lo sofrío en la sartén con una cucharada de aceite de oliva durante cinco minutos',
      timerMinutes: 5,
    },
    {
      body: 'Echo un bote de garbanzos cocidos que son unos 400 g escurridos y un puñado de espinacas',
      timerMinutes: null,
    },
    { body: 'Los salte todo tres minutos más', timerMinutes: 3 },
    { body: 'Le pongo sal y un chorrito de limón', timerMinutes: null },
  ];
  const SECOND_INGREDIENTS = [
    'media cebolla',
    'dos dientes de ajo',
    'una cucharada de aceite de oliva',
    'un bote de garbanzos cocidos (unos 400 g escurridos)',
    'un puñado de espinacas',
    'sal',
    'un chorrito de limón',
  ];

  it.each(['dictation', 'text'] as const)('reads the second iPhone test from %s', (method) => {
    const draft = parseRecipeText(SECOND, method);
    expect(draft.title).toBe('Garbanzos salteados con espinacas');
    expect(draft.servings).toBe(2);
    expect(draft.ingredients.map((i) => i.text)).toEqual(SECOND_INGREDIENTS);
    expect(draft.steps).toEqual(SECOND_STEPS);
  });

  it('reads it the same all in lowercase ("los salteo")', () => {
    const draft = parseRecipeText(
      SECOND.toLowerCase().replace('los salte ', 'los salteo '),
      'dictation',
    );
    expect(draft.title).toBe('Garbanzos salteados con espinacas');
    expect(draft.ingredients.map((i) => i.text)).toEqual(SECOND_INGREDIENTS);
    expect(draft.steps.map((s) => s.timerMinutes)).toEqual([null, 5, null, 3, null]);
    expect(draft.steps[3]?.body).toBe('Los salteo todo tres minutos más');
  });

  it('keeps plural nouns after "los/las" inside the step', () => {
    const draft = parseRecipeText(
      'a esta receta la llamo pisto rápido primero pico un calabacín luego añado los tomates y las cebollas y lo cocino veinte minutos',
      'dictation',
    );
    expect(draft.steps.map((s) => s.body)).toEqual([
      'Pico un calabacín',
      'Añado los tomates y las cebollas',
      'Lo cocino veinte minutos',
    ]);
  });

  // Transcription exactly as it arrived: one paragraph, no punctuation, recognition errors included.
  const NARRATED =
    'A esta receta la llamo garbanzos salteados con espinacas y da para dos personas primero pico media cebolla y dos dientes de ajo y lo sofrían no sartén con una cucharada de aceite de oliva durante cinco minutos luego echo un bote de garbanzos cocidos que son unos 400 g escurridos y un puñado de espinacas lo salte todo tres minutos más y al final le pongo un reto de sal y un poco y un chorrito de limón';

  it.each(['dictation', 'text'] as const)('reads it the same from %s', (method) => {
    const draft = parseRecipeText(NARRATED, method);
    expect(draft.title).toBe('Garbanzos salteados con espinacas');
    expect(draft.servings).toBe(2);
    expect(draft.description).toBeNull();
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      'media cebolla',
      'dos dientes de ajo',
      'una cucharada de aceite de oliva',
      // "un bote" and "unos 400 g escurridos" are the same ingredient; the approximation stays.
      'un bote de garbanzos cocidos (unos 400 g escurridos)',
      'un puñado de espinacas',
      'un reto de sal y un poco',
      'un chorrito de limón',
    ]);
    expect(draft.steps).toEqual([
      { body: 'Pico media cebolla y dos dientes de ajo', timerMinutes: null },
      {
        body: 'Lo sofrían no sartén con una cucharada de aceite de oliva durante cinco minutos',
        timerMinutes: 5,
      },
      {
        body: 'Echo un bote de garbanzos cocidos que son unos 400 g escurridos y un puñado de espinacas',
        timerMinutes: null,
      },
      { body: 'Lo salte todo tres minutos más', timerMinutes: 3 },
      { body: 'Le pongo un reto de sal y un poco y un chorrito de limón', timerMinutes: null },
    ]);
    // The salt amount is flagged; steps split from a narration are flagged for a check.
    expect(draft.review).toEqual([
      { field: 'ingredients', reason: 'unclear', index: 5 },
      { field: 'steps', reason: 'guessed' },
    ]);
  });

  it('reads other narrations with the same rules', () => {
    const soup = parseRecipeText(
      'hoy voy a hacer crema de calabacín para cuatro personas primero corto dos calabacines y una cebolla luego los pongo a cocer en un litro de agua durante veinte minutos después lo trituro con un poco de queso y sal al gusto',
      'dictation',
    );
    expect(soup.title).toBe('Crema de calabacín');
    expect(soup.servings).toBe(4);
    expect(soup.ingredients.map((i) => i.text)).toEqual([
      'dos calabacines',
      'una cebolla',
      'un litro de agua',
      'un poco de queso',
      'sal al gusto',
    ]);
    expect(soup.steps.map((s) => s.timerMinutes)).toEqual([null, 20, null]);

    const pasta = parseRecipeText(
      'I call it quick tomato pasta and it serves two first boil two hundred grams of pasta for ten minutes then add a can of tomatoes and a pinch of salt',
      'dictation',
    );
    expect(pasta.title).toBe('Quick tomato pasta');
    expect(pasta.servings).toBe(2);
    expect(pasta.ingredients.map((i) => i.text)).toEqual([
      'two hundred grams of pasta',
      'a can of tomatoes',
      'a pinch of salt',
    ]);
  });

  it('leaves an unsure title pending instead of copying the paragraph', () => {
    const draft = parseRecipeText(
      'pon dos huevos en una sartén con un chorrito de aceite y cuando estén hechos añade sal y sirve con un poco de pan',
      'dictation',
    );
    expect(draft.title).toBeNull();
    expect(draft.review).toContainEqual({ field: 'title', reason: 'missing' });
    expect(draft.ingredients.map((i) => i.text)).toEqual([
      'dos huevos',
      'un chorrito de aceite',
      'sal',
      'un poco de pan',
    ]);
    expect(draft.steps.map((s) => s.body)).toEqual([
      'Pon dos huevos en una sartén con un chorrito de aceite',
      'Cuando estén hechos añade sal y sirve con un poco de pan',
    ]);
  });
});
