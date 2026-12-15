/**
 * QuéComo · import-recipe-url (Supabase Edge Function, ADR 0012).
 *
 * Reads a public web page for "Pegar enlace" and returns only what the app needs to build a
 * recipe draft: the JSON-LD blocks (Schema.org/Recipe), a few <meta> tags and the final URL.
 * With `kind: "image"` it returns the bytes of a suggested photo (the app's CSP does not allow
 * loading images from other sites). Parsing into a recipe happens in the app
 * (src/domain/recipes/import/schema-org.ts), so this function stays small and dependency-free.
 *
 * Safety: only signed-in users (verify_jwt, the default, plus a role check: the public anon key
 * is refused); http/https on ports 80/443; no
 * credentials in URLs; public destinations only, checked again after every redirect (at most 5),
 * with DNS resolution when the runtime allows it; 8 s per request; 2 MB of HTML or 8 MB per
 * image; nothing is stored. Cost: the free Edge Functions quota (no recurring cost).
 *
 * Single file on purpose: it can be pasted in Supabase Dashboard › Edge Functions › Via editor.
 */

export const LIMITS = {
  timeoutMs: 8000,
  maxRedirects: 5,
  maxHtmlBytes: 2 * 1024 * 1024,
  maxImageBytes: 8 * 1024 * 1024,
  maxJsonLdBlocks: 12,
  maxJsonLdChars: 400_000,
  maxOutlineChars: 60_000,
} as const;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const USER_AGENT =
  'Mozilla/5.0 (compatible; QueComoRecipeImport/1.0; +https://quecomo-app.netlify.app)';

export class ImportError extends Error {
  constructor(
    readonly code:
      'invalid_url' | 'blocked' | 'unreachable' | 'too_large' | 'not_html' | 'not_image',
  ) {
    super(code);
  }
}

// --- Destination checks ------------------------------------------------------------------------

function ipv4Parts(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  return parts.every((p) => p <= 255) ? parts : null;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and metadata addresses. */
export function isPrivateAddress(address: string): boolean {
  const host = address.replace(/^\[|\]$/g, '').toLowerCase();
  const v4 = ipv4Parts(host.startsWith('::ffff:') ? host.slice(7) : host);
  if (v4) {
    const [a, b] = v4 as [number, number, number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (host.includes(':')) {
    return (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('ff') ||
      host.startsWith('::ffff:')
    );
  }
  return false;
}

/** Validates the URL itself (scheme, port, credentials, obviously internal host names). */
export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ImportError('invalid_url');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ImportError('invalid_url');
  if (url.username || url.password) throw new ImportError('invalid_url');
  if (url.port && url.port !== '80' && url.port !== '443') throw new ImportError('blocked');
  const host = url.hostname.toLowerCase();
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    /\.(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host) ||
    isPrivateAddress(host)
  ) {
    throw new ImportError('blocked');
  }
  return url;
}

type Resolver = (host: string, type: 'A' | 'AAAA') => Promise<string[]>;

function denoResolver(): Resolver | null {
  const deno = (globalThis as unknown as { Deno?: { resolveDns?: Resolver } }).Deno;
  return typeof deno?.resolveDns === 'function' ? deno.resolveDns.bind(deno) : null;
}

/** Resolves the host and refuses it if any address is private (when the runtime can resolve). */
export async function checkResolved(url: URL, resolve: Resolver | null = denoResolver()) {
  if (!resolve || ipv4Parts(url.hostname) || url.hostname.includes(':')) return;
  const addresses = (
    await Promise.all(
      (['A', 'AAAA'] as const).map((type) =>
        resolve(url.hostname, type).catch(() => [] as string[]),
      ),
    )
  ).flat();
  if (!addresses.length) throw new ImportError('unreachable');
  if (addresses.some(isPrivateAddress)) throw new ImportError('blocked');
}

/** fetch with manual redirects: every hop is validated again. */
export async function safeFetch(
  raw: string,
  accept: string,
  fetcher: typeof fetch = fetch,
  resolve: Resolver | null = denoResolver(),
): Promise<{ response: Response; finalUrl: string }> {
  let url = checkUrl(raw);
  const signal = AbortSignal.timeout(LIMITS.timeoutMs);
  for (let hop = 0; hop <= LIMITS.maxRedirects; hop++) {
    await checkResolved(url, resolve);
    let response: Response;
    try {
      response = await fetcher(url.toString(), {
        redirect: 'manual',
        signal,
        headers: { accept, 'user-agent': USER_AGENT, 'accept-language': 'es-ES,es;q=0.9,en;q=0.8' },
      });
    } catch {
      throw new ImportError('unreachable');
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new ImportError('unreachable');
      url = checkUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new ImportError('unreachable');
    }
    return { response, finalUrl: url.toString() };
  }
  throw new ImportError('unreachable');
}

/** Reads at most `max` bytes; larger bodies are refused, not truncated. */
export async function readLimited(response: Response, max: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > max) {
    await response.body?.cancel();
    throw new ImportError('too_large');
  }
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new ImportError('too_large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

// --- HTML extraction -------------------------------------------------------------------------

export interface PageData {
  finalUrl: string;
  jsonLd: string[];
  meta: Record<string, string>;
  /**
   * The main content as plain lines: "# " before a heading and "- " before a list item. Many blogs
   * publish a Schema.org/Recipe without ingredients or steps (or none at all) and only show them in
   * the article; the app reads them from here (src/domain/recipes/import/page-outline.ts).
   */
  outline: string;
}

const META_KEYS = new Set([
  'og:title',
  'og:image',
  'og:image:secure_url',
  'og:image:alt',
  'og:type',
  'og:site_name',
  'og:description',
  'twitter:image',
  'author',
  'article:author',
  'description',
]);

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: '\u00a0',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  deg: 'º',
  ordm: 'º',
  ordf: 'ª',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  uuml: 'ü',
  ccedil: 'ç',
  agrave: 'à',
  egrave: 'è',
  ograve: 'ò',
  iexcl: '¡',
  iquest: '¿',
};

function decodeText(value: string): string {
  return decodeAttribute(
    value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, code: string) => {
      const point = code.startsWith('#x')
        ? parseInt(code.slice(2), 16)
        : code.startsWith('#')
          ? parseInt(code.slice(1), 10)
          : null;
      if (point !== null) return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
      return NAMED_ENTITIES[code] ?? whole;
    }),
  );
}

/** Elements that never hold the recipe: removed with their content before reading the text. */
const NOISE =
  /<(script|style|noscript|template|svg|iframe|form|nav|aside|header|footer|figure|select|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

/**
 * The page's main content (the longest <article>, else <main>, else <body>) as plain lines:
 * headings as "# text", list items as "- text", one line per paragraph or <br>.
 */
export function extractOutline(html: string): string {
  const clean = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(NOISE, ' ');
  const regions = (tag: string) =>
    [...clean.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi'))].map(
      (m) => m[1] ?? '',
    );
  const longest = (list: string[]) =>
    list.reduce<string | null>((a, b) => (a === null || b.length > a.length ? b : a), null);
  const region =
    longest(regions('article')) ?? longest(regions('main')) ?? regions('body')[0] ?? clean;
  const text = region
    .replace(/<h[1-6]\b[^>]*>/gi, '\n# ')
    .replace(/<\/h[1-6]\s*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/?(p|div|li|ul|ol|tr|table|section|dd|dt|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const lines: string[] = [];
  let size = 0;
  for (const raw of decodeText(text).split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line === '-' || line === '#') continue;
    size += line.length + 1;
    if (size > LIMITS.maxOutlineChars) break;
    lines.push(line);
  }
  return lines.join('\n');
}

function decodeAttribute(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attribute(tag: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? decodeAttribute(m[2] ?? m[3] ?? m[4] ?? '') : null;
}

/** JSON-LD blocks, meta tags and the <title>, by plain scanning (no DOM in the edge runtime). */
export function extractPage(html: string, finalUrl: string): PageData {
  const jsonLd: string[] = [];
  const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let total = 0;
  for (let m = scripts.exec(html); m; m = scripts.exec(html)) {
    if (!/type\s*=\s*["']?application\/ld\+json/i.test(m[1] ?? '')) continue;
    const body = (m[2] ?? '').trim();
    if (!body || total + body.length > LIMITS.maxJsonLdChars) continue;
    jsonLd.push(body);
    total += body.length;
    if (jsonLd.length >= LIMITS.maxJsonLdBlocks) break;
  }
  const meta: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attribute(tag, 'property') ?? attribute(tag, 'name') ?? '').toLowerCase();
    const content = attribute(tag, 'content');
    if (META_KEYS.has(key) && content && !(key in meta)) meta[key] = content.slice(0, 2000);
  }
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (title) meta.title = decodeText(title.trim()).slice(0, 300);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(html)?.[1];
  const h1Text = h1
    ? decodeText(h1.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  if (h1Text) meta.h1 = h1Text.slice(0, 300);
  return { finalUrl, jsonLd, meta, outline: extractOutline(html) };
}

// --- HTTP handler ----------------------------------------------------------------------------

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  });

/**
 * The gateway (verify_jwt) has already checked the token's signature, but the public anon key is a
 * valid JWT too: only a signed-in user's session token (role "authenticated") may use the function.
 */
export function isSignedIn(request: Request): boolean {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  const payload = token?.split('.')[1];
  if (!payload) return false;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
      role?: unknown;
      sub?: unknown;
    };
    return claims.role === 'authenticated' && typeof claims.sub === 'string' && claims.sub !== '';
  } catch {
    return false;
  }
}

export async function handle(request: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!isSignedIn(request)) return json({ error: 'unauthorized' }, 401);
  let body: { url?: unknown; kind?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_url' }, 400);
  }
  if (typeof body.url !== 'string' || body.url.length > 2000)
    return json({ error: 'invalid_url' }, 400);
  try {
    if (body.kind === 'image') {
      const { response } = await safeFetch(body.url, IMAGE_TYPES.join(', '), fetcher);
      const type = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (!IMAGE_TYPES.includes(type)) {
        await response.body?.cancel();
        throw new ImportError('not_image');
      }
      const bytes = await readLimited(response, LIMITS.maxImageBytes);
      return new Response(new Blob([bytes as BlobPart]), {
        headers: { ...CORS, 'content-type': type, 'cache-control': 'no-store' },
      });
    }
    const { response, finalUrl } = await safeFetch(
      body.url,
      'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      fetcher,
    );
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    if (type && !type.includes('html') && !type.includes('xml')) {
      await response.body?.cancel();
      throw new ImportError('not_html');
    }
    const bytes = await readLimited(response, LIMITS.maxHtmlBytes);
    const html = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return json(extractPage(html, finalUrl));
  } catch (error) {
    const code = error instanceof ImportError ? error.code : 'unreachable';
    // 200 with an error code: the app keeps the draft and shows what happened.
    return json({ error: code });
  }
}

const runtime = (
  globalThis as unknown as { Deno?: { serve?: (h: (r: Request) => Promise<Response>) => void } }
).Deno;
if (typeof runtime?.serve === 'function') runtime.serve((request) => handle(request));
