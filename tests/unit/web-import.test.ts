import { describe, expect, it } from 'vitest';
import {
  cleanText,
  draftFromPage,
  isoMinutes,
  plausibleDishImage,
  type PageData,
} from '@/domain/recipes/import/schema-org';
import { applyImportDraft } from '@/features/recipes/import/apply-draft';
import { toFormValues } from '@/features/recipes/recipe-form-schema';
import {
  checkUrl,
  extractPage,
  handle,
  isPrivateAddress,
  readLimited,
  safeFetch,
} from '../../supabase/functions/import-recipe-url/index';

const URL_ = 'https://www.recetas.example/lentejas';
const page = (jsonLd: unknown[], meta: Record<string, string> = {}): PageData => ({
  finalUrl: URL_,
  jsonLd: jsonLd.map((block) => JSON.stringify(block)),
  meta,
});

const FULL = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', name: 'Recetas' },
    {
      '@type': ['Recipe', 'NewsArticle'],
      name: 'Lentejas estofadas &amp; chorizo',
      description: '<p>Un clásico de cuchara.</p>',
      author: [{ '@type': 'Person', name: 'Ana Cocina' }],
      image: [{ '@type': 'ImageObject', url: '/img/lentejas-1200.jpg' }],
      recipeYield: ['4', '4 raciones'],
      prepTime: 'PT15M',
      cookTime: 'PT45M',
      recipeIngredient: ['300 g de lentejas', '1 chorizo', '1&nbsp;zanahoria'],
      recipeInstructions: [
        {
          '@type': 'HowToSection',
          name: 'Sofrito',
          itemListElement: [{ '@type': 'HowToStep', text: 'Pica la verdura.' }],
        },
        { '@type': 'HowToStep', text: 'Cuece 40 minutos.' },
      ],
    },
  ],
};

describe('Schema.org/Recipe → draft', () => {
  it('fills title, servings, times, ingredients, steps, author and the recipe photo', () => {
    const result = draftFromPage(page([FULL]), URL_);
    expect(result.found).toBe(true);
    expect(result.partial).toBe(false);
    const d = result.draft;
    expect(d.title).toBe('Lentejas estofadas & chorizo');
    expect(d.description).toBe('Un clásico de cuchara.');
    expect(d.servings).toBe(4);
    expect(d.totalMinutes).toBe(60);
    expect(d.ingredients.map((i) => i.text)).toEqual([
      '300 g de lentejas',
      '1 chorizo',
      '1 zanahoria',
    ]);
    expect(d.steps.map((s) => s.body)).toEqual(['Pica la verdura.', 'Cuece 40 minutos.']);
    expect(d.source).toMatchObject({ method: 'url', url: URL_, author: 'Ana Cocina' });
    expect(result.photo).toEqual({
      url: 'https://www.recetas.example/img/lentejas-1200.jpg',
      origin: 'recipe',
    });
  });

  it('reads instructions given as one text block', () => {
    const recipe = {
      '@type': 'Recipe',
      name: 'Gazpacho',
      recipeIngredient: ['1 kg de tomates'],
      recipeInstructions: '1. Trocea. 2. Tritura.\n3. Enfría.',
    };
    expect(draftFromPage(page([recipe]), URL_).draft.steps.map((s) => s.body)).toEqual([
      'Trocea.',
      'Tritura.',
      'Enfría.',
    ]);
  });

  it('a partial recipe fills what it has and marks the rest', () => {
    const result = draftFromPage(
      page([{ '@type': 'Recipe', recipeIngredient: ['2 huevos'] }]),
      URL_,
    );
    expect(result.found).toBe(true);
    expect(result.partial).toBe(true);
    expect(result.draft.title).toBeNull();
    expect(result.draft.review).toEqual(
      expect.arrayContaining([
        { field: 'title', reason: 'missing' },
        { field: 'steps', reason: 'missing' },
      ]),
    );
  });

  it('a page without a recipe keeps only the link, with no title and no photo', () => {
    const result = draftFromPage(
      page([{ '@type': 'Organization', name: 'Blog' }], {
        'og:image': '/uploads/2026/plato.jpg',
        title: 'Mi blog de cocina - todo sobre recetas fáciles',
      }),
      URL_,
    );
    expect(result.found).toBe(false);
    expect(result.draft.title).toBeNull();
    expect(result.draft.ingredients).toEqual([]);
    expect(result.photo).toBeNull();
  });

  it('broken JSON-LD is ignored, not fatal', () => {
    expect(draftFromPage({ finalUrl: URL_, jsonLd: ['{oops'], meta: {} }, URL_).found).toBe(false);
  });

  it('uses og:image only when it looks like the dish', () => {
    const noImage = { '@type': 'Recipe', name: 'Tarta', recipeIngredient: ['x'] };
    expect(
      draftFromPage(page([noImage], { 'og:image': '/uploads/2026/11/tarta-queso.jpg' }), URL_)
        .photo,
    ).toEqual({
      url: 'https://www.recetas.example/uploads/2026/11/tarta-queso.jpg',
      origin: 'page',
    });
    for (const generic of [
      '/logo.png',
      '/wp-content/themes/blog/img/share.jpg',
      '/images/default-og.jpg',
      '/static/banner-home.jpg',
      '/a/b.svg',
      '/og.jpg',
    ]) {
      expect(plausibleDishImage(generic, URL_)).toBeNull();
    }
  });

  it('applying a web import keeps the original link and what the person wrote', () => {
    const initial = toFormValues();
    const current = { ...initial, title: 'Mis lentejas', sourceUrl: URL_ };
    const { values } = applyImportDraft(current, draftFromPage(page([FULL]), URL_).draft, initial);
    expect(values.title).toBe('Mis lentejas');
    expect(values.sourceUrl).toBe(URL_);
    expect(values.sourceAuthor).toBe('Ana Cocina');
    expect(values.ingredients).toHaveLength(3);
  });

  it('parses ISO durations and cleans HTML text', () => {
    expect(isoMinutes('PT1H30M')).toBe(90);
    expect(isoMinutes('P0DT0H45M')).toBe(45);
    expect(isoMinutes('PT')).toBeNull();
    expect(isoMinutes('45 min')).toBeNull();
    expect(cleanText('Sal &amp; pimienta<br>al gusto &#8211; fin')).toBe(
      'Sal & pimienta\nal gusto – fin',
    );
  });
});

describe('import-recipe-url function: destinations', () => {
  it('refuses private, local and odd destinations', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '0.0.0.0',
    ]) {
      expect(isPrivateAddress(address)).toBe(true);
    }
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
    for (const raw of [
      'http://localhost/x',
      'http://127.0.0.1/',
      'http://[::1]/',
      'http://intranet/',
      'http://printer.local/',
      'https://example.com:8443/',
      'ftp://example.com/',
      'https://user:pass@example.com/',
      'file:///etc/passwd',
    ]) {
      expect(() => checkUrl(raw)).toThrow();
    }
    expect(checkUrl('https://www.example.com/receta').hostname).toBe('www.example.com');
  });

  const jwt = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=+$/, '')}.sig`;
  const signedIn = { authorization: `Bearer ${jwt({ sub: 'u1', role: 'authenticated' })}` };

  const response = (status: number, body = '', headers: Record<string, string> = {}) =>
    new Response(status >= 300 && status < 400 ? null : body, { status, headers });

  it('checks every redirect again', async () => {
    const fetcher = (async (url: string) =>
      url.startsWith('https://short.example')
        ? response(302, '', { location: 'http://169.254.169.254/latest/meta-data' })
        : response(200, 'secret')) as unknown as typeof fetch;
    await expect(safeFetch('https://short.example/r', 'text/html', fetcher, null)).rejects.toThrow(
      'blocked',
    );
  });

  it('refuses names that resolve to private addresses', async () => {
    const fetcher = (async () => response(200, 'ok')) as unknown as typeof fetch;
    const resolve = async () => ['10.0.0.5'];
    await expect(safeFetch('https://evil.example/', 'text/html', fetcher, resolve)).rejects.toThrow(
      'blocked',
    );
  });

  it('refuses bodies over the limit', async () => {
    await expect(readLimited(response(200, 'x'.repeat(50)), 10)).rejects.toThrow('too_large');
    await expect(
      readLimited(response(200, 'x', { 'content-length': '999999999' }), 10),
    ).rejects.toThrow('too_large');
  });

  it('extracts JSON-LD and meta tags from HTML', () => {
    const html = `<html><head><title>Lentejas | Blog</title>
      <meta property="og:image" content="https://x.example/a/b.jpg">
      <meta name="author" content='Ana'>
      <script type="application/ld+json">{"@type":"Recipe","name":"Lentejas"}</script>
      <script>var x = 1;</script></head></html>`;
    const data = extractPage(html, 'https://x.example/l');
    expect(data.jsonLd).toEqual(['{"@type":"Recipe","name":"Lentejas"}']);
    expect(data.meta).toMatchObject({
      'og:image': 'https://x.example/a/b.jpg',
      author: 'Ana',
      title: 'Lentejas | Blog',
    });
  });

  it('answers with an error code instead of failing when the page cannot be read', async () => {
    const fetcher = (async () => response(404, 'nope')) as unknown as typeof fetch;
    const res = await handle(
      new Request('https://fn.example', {
        method: 'POST',
        headers: signedIn,
        body: JSON.stringify({ url: 'https://example.com/x' }),
      }),
      fetcher,
    );
    expect(await res.json()).toEqual({ error: 'unreachable' });
  });

  it('refuses the public anon key and requests without a session', async () => {
    const fetcher = (async () => response(200, '<html>')) as unknown as typeof fetch;
    for (const authorization of [
      `Bearer ${jwt({ role: 'anon', iss: 'supabase' })}`,
      'Bearer not-a-jwt',
      '',
    ]) {
      const res = await handle(
        new Request('https://fn.example', {
          method: 'POST',
          headers: { authorization },
          body: JSON.stringify({ url: 'https://example.com/x' }),
        }),
        fetcher,
      );
      expect(res.status).toBe(401);
    }
  });

  it('only returns images for kind=image', async () => {
    const fetcher = (async () =>
      response(200, '<html>', { 'content-type': 'text/html' })) as unknown as typeof fetch;
    const res = await handle(
      new Request('https://fn.example', {
        method: 'POST',
        headers: signedIn,
        body: JSON.stringify({ url: 'https://example.com/x.jpg', kind: 'image' }),
      }),
      fetcher,
    );
    expect(await res.json()).toEqual({ error: 'not_image' });
  });
});
