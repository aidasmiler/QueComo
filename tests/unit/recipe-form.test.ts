import { afterEach, describe, expect, it } from 'vitest';
import {
  DETAIL_SECTIONS,
  sectionForField,
  sectionsWithData,
  summariseDetails,
  type DetailValues,
} from '@/domain/recipes/form-sections';
import {
  clearDraft,
  clearUserDrafts,
  DRAFT_TTL_DAYS,
  draftKey,
  readDraft,
  writeDraft,
} from '@/features/recipes/recipe-drafts';
import {
  hasDraftContent,
  recipeFormSchema,
  toFormValues,
  type RecipeFormValues,
} from '@/features/recipes/recipe-form-schema';
import { normaliseSourceUrl } from '@/domain/recipes/source-url';

const empty = (): RecipeFormValues => toFormValues();

describe('sectionForField', () => {
  it('keeps the basic fields out of "Añadir más detalles"', () => {
    for (const path of [
      'title',
      'baseServings',
      'totalMinutes',
      'ingredients.0.text',
      'steps.2.body',
      'ingredientsPaste',
      'stepsPaste',
    ]) {
      expect(sectionForField(path)).toBeNull();
    }
  });

  it('maps every advanced field to its section', () => {
    expect(sectionForField('description')).toBe('description');
    expect(sectionForField('difficulty')).toBe('description');
    expect(sectionForField('activeMinutes')).toBe('times');
    expect(sectionForField('passiveMinutes')).toBe('times');
    expect(sectionForField('categories')).toBe('organisation');
    expect(sectionForField('tagKeys')).toBe('organisation');
    expect(sectionForField('methods.1.label')).toBe('equipment');
    expect(sectionForField('optionalUtensils')).toBe('equipment');
    expect(sectionForField('freezingNotes')).toBe('storage');
    expect(sectionForField('sourceUrl')).toBe('notes');
    expect(sectionForField('steps.3.timer')).toBe('timers');
    expect(DETAIL_SECTIONS).toHaveLength(7);
  });
});

describe('summariseDetails', () => {
  const base = (patch: Partial<DetailValues> = {}): DetailValues => ({ ...empty(), ...patch });

  it('reports no data for a new, untouched recipe', () => {
    expect(sectionsWithData(summariseDetails(base()))).toEqual([]);
  });

  it('flags every section that holds something', () => {
    const summary = summariseDetails(
      base({
        difficulty: 'easy',
        activeMinutes: '20',
        passiveMinutes: 'x',
        categories: ['def:pasta'],
        equipmentStatus: 'defined',
        methods: [
          { label: '', utensils: ['def:oven'] },
          { label: '', utensils: [] },
        ],
        freezingNotes: 'Hasta 3 meses',
        sourceUrl: 'https://example.com',
        steps: [
          { body: 'Hornear', timer: '25' },
          { body: 'Servir', timer: '' },
        ],
      }),
    );
    expect(sectionsWithData(summary)).toEqual([...DETAIL_SECTIONS]);
    expect(summary.times).toEqual({ active: 20, passive: null });
    expect(summary.equipment.methods).toBe(1);
    expect(summary.timers.count).toBe(1);
  });

  it('counts "no special utensils" as data, "unspecified" as empty', () => {
    expect(sectionsWithData(summariseDetails(base({ equipmentStatus: 'none' })))).toEqual([
      'equipment',
    ]);
  });
});

describe('form schema', () => {
  it('lets a recipe through with only the basic fields', () => {
    const values = {
      ...empty(),
      title: 'Tortilla',
      ingredientsPaste: '4 huevos',
      stepsPaste: 'Batir.',
    };
    expect(recipeFormSchema.safeParse(values).success).toBe(true);
  });

  it('reports advanced errors on their own paths', () => {
    const result = recipeFormSchema.safeParse({
      ...empty(),
      title: 'Tortilla',
      sourceUrl: 'no es un enlace',
      steps: [{ body: 'Batir', timer: 'diez' }],
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path.join('.')) ?? [];
    expect(paths).toEqual(['sourceUrl', 'steps.0.timer']);
    expect(paths.map(sectionForField)).toEqual(['notes', 'timers']);
  });

  it('knows when there is something worth keeping as a draft', () => {
    expect(hasDraftContent(empty())).toBe(false);
    expect(hasDraftContent({ ...empty(), baseServings: '6' })).toBe(false);
    expect(hasDraftContent({ ...empty(), stepsPaste: 'Batir' })).toBe(true);
  });
});

describe('recipe drafts', () => {
  afterEach(() => localStorage.clear());
  const values = (): RecipeFormValues => ({ ...empty(), title: 'Lentejas', notes: 'De la abuela' });

  it('stores one draft per account and household', () => {
    writeDraft('user-a', 'home-1', values(), ['category:def:soup']);
    writeDraft('user-a', 'home-2', { ...values(), title: 'Otra' }, []);
    expect(readDraft('user-a', 'home-1')?.values.title).toBe('Lentejas');
    expect(readDraft('user-a', 'home-1')?.dismissed).toEqual(['category:def:soup']);
    expect(readDraft('user-a', 'home-2')?.values.title).toBe('Otra');
    expect(readDraft('user-b', 'home-1')).toBeNull();
  });

  it('clears a draft, or every draft of one account on sign-out', () => {
    writeDraft('user-a', 'home-1', values(), []);
    writeDraft('user-a', 'home-2', values(), []);
    writeDraft('user-b', 'home-1', values(), []);
    clearDraft('user-a', 'home-1');
    expect(readDraft('user-a', 'home-1')).toBeNull();
    clearUserDrafts('user-a');
    expect(readDraft('user-a', 'home-2')).toBeNull();
    expect(readDraft('user-b', 'home-1')?.values.title).toBe('Lentejas');
  });

  it('drops expired and malformed drafts', () => {
    const old = new Date('2026-11-01T10:00:00Z');
    writeDraft('user-a', 'home-1', values(), [], old);
    const later = new Date(old.getTime() + (DRAFT_TTL_DAYS + 1) * 86_400_000);
    expect(readDraft('user-a', 'home-1', later)).toBeNull();
    expect(localStorage.getItem(draftKey('user-a', 'home-1'))).toBeNull();

    localStorage.setItem(draftKey('user-a', 'home-1'), '{"savedAt":"ayer","values":{}}');
    expect(readDraft('user-a', 'home-1')).toBeNull();
    localStorage.setItem(draftKey('user-a', 'home-1'), 'not json');
    expect(readDraft('user-a', 'home-1')).toBeNull();
  });

  it('rejects drafts with unknown catalogue keys', () => {
    writeDraft('user-a', 'home-1', values(), []);
    const raw = JSON.parse(localStorage.getItem(draftKey('user-a', 'home-1')) ?? '{}') as {
      values: { categories: string[] };
    };
    raw.values.categories = ['<script>'];
    localStorage.setItem(draftKey('user-a', 'home-1'), JSON.stringify(raw));
    expect(readDraft('user-a', 'home-1')).toBeNull();
  });
});

describe('normaliseSourceUrl', () => {
  it('accepts web addresses as people paste them', () => {
    expect(normaliseSourceUrl('https://www.recetas.com/tortilla')).toBe(
      'https://www.recetas.com/tortilla',
    );
    expect(normaliseSourceUrl('  http://blog.example.es  ')).toBe('http://blog.example.es/');
    expect(normaliseSourceUrl('www.recetas.com/tortilla?x=1')).toBe(
      'https://www.recetas.com/tortilla?x=1',
    );
    expect(normaliseSourceUrl('instagram.com/p/abc')).toBe('https://instagram.com/p/abc');
    expect(normaliseSourceUrl('https://cocina.españa.es')).not.toBeNull();
  });

  it('rejects text that is not a usable link', () => {
    for (const bad of [
      'no es un enlace',
      'hola',
      'https://hola',
      'https://',
      'http:/x.com',
      'htps://x.com',
      'https://receta de mi madre.com',
      'ftp://x.com',
      'javascript:alert(1)',
      'mailto:a@b.com',
      'https://user:pass@x.com',
      'https://x.c',
      'https://-x.com',
      'receta.123',
    ]) {
      expect(normaliseSourceUrl(bad), bad).toBeNull();
    }
  });
});
