import { describe, expect, it } from 'vitest';
import {
  cleanText,
  draftFromPage,
  isoMinutes,
  plausibleDishImage,
  type PageData,
} from '@/domain/recipes/import/schema-org';
import { parseIngredientLine } from '@/domain/recipes/quantity';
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

/**
 * Real case (2026-12-15, factorgastronomic.com): a WordPress blog whose Schema.org/Recipe has the
 * name, photo, yield and times but no ingredients or steps; those are only in the article, under
 * an <h2> with a typo ("Ingredienes"), as a <p> with <br> and an <ol>. Synthetic text, same shape.
 */
const BLOG_HTML = `<!doctype html><html><head>
<title>Pizza de higos y queso azul, receta paso a paso - Blog de cocina</title>
<meta property="og:site_name" content="Blog de cocina">
<meta property="og:title" content="Pizza de higos y queso azul, receta paso a paso">
<meta name="description" content="Una pizza dulce y salada.">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Pizza de higos y queso azul","image":"https://blog.example/wp-content/uploads/2024/10/pizza-higos.jpg","prepTime":"PT5M","totalTime":"PT15M","recipeYield":"1","author":{"@type":"Person","name":"Pau"},"nutrition":{"@type":"NutritionInformation"}}</script>
<style>.x{color:red}</style></head><body>
<header><nav><ul><li><a href="/">Ingredientes de temporada</a></li><li>Recetas</li></ul></nav></header>
<main><article class="post"><h1 class="post-title">Pizza de higos y queso azul</h1>
<p>Una introducción larga sobre la pizza que no es parte de la receta.</p>
<div class="ad"><script>window.ads=1</script></div>
<h2>Ingredienes para una pizza individual</h2>
<p>225 g de <a href="/masa">masa de pizza</a><br>
4 higos&nbsp;maduros<br>
60 g de queso azul<br>
Miel (al gusto)</p>
<h2>Notas:</h2>
<p>Se puede usar gorgonzola.</p>
<h2>Preparaci&oacute;n de la pizza de higos</h2>
<ol>
<li>Precalentar el horno a 250 &ordm;C.</li>
<li>Estirar la masa y repartir el queso.</li>
<li>Hornear durante 8-10 minutos.</li>
<li>A&ntilde;adir los higos y la miel.</li>
</ol>
<h3>Si te ha gustado esta receta</h3>
<p>Prueba también la pizza tropical.</p>
</article>
<article class="related"><h3>Entradas relacionadas</h3></article></main>
<footer><p>Ingredientes: aviso legal</p></footer>
<form><p>Comenta</p></form></body></html>`;

describe('recipes shown in the article (Schema.org without ingredients or steps)', () => {
  it('the function sends the article as an outline, without menus, ads or comments', () => {
    const data = extractPage(BLOG_HTML, 'https://blog.example/pizza');
    expect(data.meta.h1).toBe('Pizza de higos y queso azul');
    expect(data.outline).toContain(
      '# Ingredienes para una pizza individual\n225 g de masa de pizza',
    );
    expect(data.outline).toContain('4 higos maduros');
    expect(data.outline).toContain('- Precalentar el horno a 250 ºC.');
    expect(data.outline).toContain('# Preparación de la pizza de higos');
    expect(data.outline).not.toMatch(/ads=|aviso legal|Comenta|temporada|color:red/);
  });

  it('fills ingredients, steps and notes from the article and keeps the structured data', () => {
    const data = extractPage(BLOG_HTML, 'https://blog.example/pizza');
    const result = draftFromPage(data, 'https://blog.example/pizza');
    expect(result.found).toBe(true);
    expect(result.partial).toBe(false);
    expect(result.draft.title).toBe('Pizza de higos y queso azul');
    expect(result.draft.servings).toBe(1);
    expect(result.draft.totalMinutes).toBe(15);
    expect(result.draft.source.author).toBe('Pau');
    expect(result.draft.ingredients.map((i) => i.text)).toEqual([
      '225 g de masa de pizza',
      '4 higos maduros',
      '60 g de queso azul',
      'Miel (al gusto)',
    ]);
    expect(result.draft.steps.map((s) => s.body)).toEqual([
      'Precalentar el horno a 250 ºC.',
      'Estirar la masa y repartir el queso.',
      'Hornear durante 8-10 minutos.',
      'Añadir los higos y la miel.',
    ]);
    expect(result.draft.review).toContainEqual({ field: 'steps', reason: 'range', index: 2 });
    expect(result.draft.notes).toBe('Se puede usar gorgonzola.');
    expect(result.draft.description).toBe('Una pizza dulce y salada.');
    expect(result.photo).toEqual({
      url: 'https://blog.example/wp-content/uploads/2024/10/pizza-higos.jpg',
      origin: 'recipe',
    });
  });

  it('structured ingredients and steps win over the article', () => {
    const result = draftFromPage(
      { ...page([FULL]), outline: '# Ingredientes\n1 cosa\n2 cosas\n# Preparación\n- Otra cosa.' },
      URL_,
    );
    expect(result.draft.ingredients.map((i) => i.text)).toContain('300 g de lentejas');
    expect(result.draft.steps.map((s) => s.body)).not.toContain('Otra cosa.');
    expect(result.draft.notes).toBeNull();
  });

  it('a page with no structured data is read from its article when it has both parts', () => {
    const outline = [
      '# Tortilla de patatas',
      'Mi abuela la hacía así.',
      'Ingredientes:',
      '- 4 huevos',
      '- 500 g de patatas',
      '- Sal',
      '# Cómo se hace',
      'Pela y corta las patatas.',
      'Fríelas 20 minutos a fuego medio.',
      'Bate los huevos y mezcla.',
    ].join('\n');
    const result = draftFromPage(
      {
        finalUrl: URL_,
        jsonLd: [],
        meta: {
          h1: 'Tortilla de patatas',
          'og:site_name': 'Recetas',
          title: 'Tortilla de patatas | Recetas',
          'og:image': '/uploads/2026/tortilla.jpg',
        },
        outline,
      },
      URL_,
    );
    expect(result.found).toBe(true);
    expect(result.draft.title).toBe('Tortilla de patatas');
    expect(result.draft.ingredients.map((i) => i.text)).toEqual([
      '4 huevos',
      '500 g de patatas',
      'Sal',
    ]);
    expect(result.draft.steps).toEqual([
      { body: 'Pela y corta las patatas.', timerMinutes: null },
      { body: 'Fríelas 20 minutos a fuego medio.', timerMinutes: 20 },
      { body: 'Bate los huevos y mezcla.', timerMinutes: null },
    ]);
    expect(result.photo).toEqual({
      url: 'https://www.recetas.example/uploads/2026/tortilla.jpg',
      origin: 'page',
    });
  });

  it('an ordinary article that only mentions ingredients is still not a recipe', () => {
    const result = draftFromPage(
      {
        finalUrl: URL_,
        jsonLd: [],
        meta: { h1: 'Los mejores restaurantes de Madrid' },
        outline:
          '# Los mejores restaurantes de Madrid\nLos ingredientes de temporada mandan.\n# Ingredientes de calidad\nEl mercado es clave.',
      },
      URL_,
    );
    expect(result.found).toBe(false);
    expect(result.draft.title).toBeNull();
  });
});

/**
 * Real case (2026-12-15, lekue.com): the Recipe has everything, but the description carries the
 * page builder's <style>, prepTime is "PT00H00M", the ingredients put the amount after the name
 * and the instructions text ends with links to other recipes. Synthetic text, same shape.
 */
describe('shop-style recipe pages', () => {
  const recipe = {
    '@context': 'http://schema.org/',
    '@type': 'Recipe',
    name: 'Receta salmón',
    description:
      '<style>#html-body [data-pb-style=X1]{display:flex}</style><div data-pb-style="X1"><p>Salmón al vapor en 10 minutos</p></div>',
    author: { '@type': 'Person', name: ' ' },
    prepTime: 'PT00H00M',
    cookTime: 'PT00H10M',
    recipeYield: 'Serves 2',
    recipeIngredient: [
      'Salmón en lomos 300g ',
      'Calabacín 1 ud ',
      'Limón ½ ud ',
      'Eneldo 2 ramitas ',
      'Sal Al gusto ',
    ],
    recipeInstructions:
      '1. Corta el calabacín en rodajas.  2. Cocina al microondas durante 3-4 minutos.   3. Añade el salmón y el eneldo.\r\n\r\nOtras ideas de recetas con salmón.\r\n\r\nTartar de salmón. \r\n\r\nSalmón teriyaki ',
  };

  it('keeps only the numbered steps, cleans the description and adds up the times', () => {
    const { draft } = draftFromPage(page([recipe]), URL_);
    expect(draft.steps.map((s) => s.body)).toEqual([
      'Corta el calabacín en rodajas.',
      'Cocina al microondas durante 3-4 minutos.',
      'Añade el salmón y el eneldo.',
    ]);
    expect(draft.description).toBe('Salmón al vapor en 10 minutos');
    expect(draft.totalMinutes).toBe(10);
    expect(draft.servings).toBe(2);
    expect(draft.source.author).toBeNull();
  });

  it('reads amounts written after the ingredient name', () => {
    const lines = draftFromPage(page([recipe]), URL_).draft.ingredients.map((i) =>
      parseIngredientLine(i.text),
    );
    expect(
      lines.map(({ name, quantity, unit, scalable }) => [name, quantity, unit, scalable]),
    ).toEqual([
      ['Salmón en lomos', 300, 'g', true],
      ['Calabacín', 1, null, true],
      ['Limón', 0.5, null, true],
      ['Eneldo', 2, 'ramitas', true],
      ['Sal Al gusto', null, null, false],
    ]);
    expect(parseIngredientLine('Hinojo 2 bulbos')).toMatchObject({
      name: 'bulbos de hinojo',
      quantity: 2,
      unit: null,
    });
    // Not an amount after the name: left as it is.
    expect(parseIngredientLine('Huevos de 2 colores').quantity).toBeNull();
    expect(parseIngredientLine('Pimienta 5 bayas y algo más').quantity).toBeNull();
  });
});
