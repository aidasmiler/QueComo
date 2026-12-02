import { describe, expect, it } from 'vitest';
import { normalizePhotoUrl, photoHost } from '@/domain/recipes/photo-link';
import { readStoredForm } from '@/features/recipes/import/import-drafts';
import { toFormValues } from '@/features/recipes/recipe-form-schema';

describe('external recipe covers', () => {
  it('accepts direct https image addresses', () => {
    expect(normalizePhotoUrl('  https://img.example.com/fotos/lentejas.jpg?w=800 ')).toBe(
      'https://img.example.com/fotos/lentejas.jpg?w=800',
    );
    expect(normalizePhotoUrl('https://cdn.example.com/a')).toBe('https://cdn.example.com/a');
  });

  it('refuses anything the database would refuse', () => {
    for (const raw of [
      '',
      'http://img.example.com/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://user:pass@img.example.com/a.jpg',
      'https://img.example.com/a b.jpg',
      'img.example.com/a.jpg',
      `https://img.example.com/${'x'.repeat(2000)}`,
    ]) {
      expect(normalizePhotoUrl(raw)).toBeNull();
    }
  });

  it('shows the host without www', () => {
    expect(photoHost('https://www.recetas.example/img/a.jpg')).toBe('recetas.example');
  });

  it('a draft keeps an accepted web photo or a pasted link', () => {
    for (const photo of [
      { url: 'https://recetas.example/a.jpg', origin: 'recipe', state: 'accepted' },
      { url: 'https://img.example.com/b.jpg', origin: 'link', state: 'accepted' },
    ]) {
      const stored = readStoredForm({
        v: 1,
        values: toFormValues(),
        dismissed: [],
        lastImport: null,
        photo,
      });
      expect(stored?.photo).toEqual(photo);
    }
  });
});
