import { describe, expect, it } from 'vitest';
import { draftFromOEmbed, socialProvider } from '@/domain/recipes/import/social';
import {
  handle,
  oembedEndpoint,
  pickOEmbed,
} from '../../supabase/functions/import-recipe-url/index';

const TIKTOK = 'https://www.tiktok.com/@cocinaconana/video/7300000000000000000';

describe('social links', () => {
  it('recognises TikTok, YouTube (Shorts too) and Instagram', () => {
    expect(socialProvider(TIKTOK)).toBe('tiktok');
    expect(socialProvider('https://vm.tiktok.com/ZMabc/')).toBe('tiktok');
    expect(socialProvider('https://www.youtube.com/shorts/abc123')).toBe('youtube');
    expect(socialProvider('https://youtu.be/abc123')).toBe('youtube');
    expect(socialProvider('https://www.instagram.com/reel/Cx/')).toBe('instagram');
    expect(socialProvider('https://www.recetas.es/x')).toBeNull();
    expect(socialProvider('https://notyoutube.com.evil.example/x')).toBeNull();
  });

  it('a caption with the recipe goes through the text parser, with author and thumbnail', () => {
    const result = draftFromOEmbed(
      {
        title:
          'Pasta cremosa de calabacín 🍝\nIngredientes:\n200 g de pasta\n1 calabacín\nPreparación:\nCuece la pasta. Saltea el calabacín.',
        authorName: 'Cocina con Ana',
        thumbnailUrl: 'https://p16-sign.tiktokcdn.com/thumb.jpg',
        provider: 'TikTok',
      },
      TIKTOK,
    );
    expect(result.found).toBe(true);
    expect(result.draft.ingredients.map((i) => i.text)).toEqual(['200 g de pasta', '1 calabacín']);
    expect(result.draft.steps.length).toBeGreaterThan(0);
    expect(result.draft.source).toMatchObject({ url: TIKTOK, author: 'Cocina con Ana' });
    expect(result.photo).toEqual({
      url: 'https://p16-sign.tiktokcdn.com/thumb.jpg',
      origin: 'post',
    });
  });

  it('a caption without the recipe keeps only the link and the text, never as title', () => {
    const result = draftFromOEmbed(
      {
        title: 'La receta más fácil del mundo 😍 #receta #fyp',
        authorName: 'Ana',
        thumbnailUrl: null,
        provider: 'YouTube',
      },
      'https://www.youtube.com/shorts/abc',
    );
    expect(result.found).toBe(false);
    expect(result.draft.title).toBeNull();
    expect(result.draft.source.originalText).toBe('La receta más fácil del mundo 😍 #receta #fyp');
    expect(result.photo).toBeNull();
  });

  it('the function only asks the official oEmbed endpoints', () => {
    expect(oembedEndpoint(TIKTOK)).toBe(
      `https://www.tiktok.com/oembed?url=${encodeURIComponent(TIKTOK)}`,
    );
    expect(oembedEndpoint('https://youtu.be/abc')).toBe(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://youtu.be/abc')}`,
    );
    expect(oembedEndpoint('https://www.instagram.com/p/x/')).toBeNull();
    expect(pickOEmbed({ title: ' hola ', author_name: 'A', thumbnail_url: 3 })).toEqual({
      title: 'hola',
      authorName: 'A',
      thumbnailUrl: null,
      provider: null,
    });
  });

  it('returns the oEmbed data through the function', async () => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ title: 'Caption', author_name: 'Ana' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    const res = await handle(
      new Request('https://fn.example', {
        method: 'POST',
        headers: {
          authorization: `Bearer x.${btoa(JSON.stringify({ sub: 'u1', role: 'authenticated' }))}.sig`,
        },
        body: JSON.stringify({ url: TIKTOK, kind: 'oembed' }),
      }),
      fetcher,
    );
    expect(asked[0]).toMatch(/^https:\/\/www\.tiktok\.com\/oembed\?url=/);
    expect(await res.json()).toEqual({
      oembed: { title: 'Caption', authorName: 'Ana', thumbnailUrl: null, provider: null },
    });
  });
});
