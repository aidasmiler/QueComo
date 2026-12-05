/**
 * External recipe covers (ADR 0014): an HTTPS image shown from its own address, never copied to
 * Storage. Same rules as the `recipes.photo_url` check in the database.
 */
export const MAX_PHOTO_URL = 2000;

/** The address to store, or null when it cannot be a cover (not https, credentials, too long…). */
export function normalizePhotoUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > MAX_PHOTO_URL || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
  const href = url.toString();
  return href.length <= MAX_PHOTO_URL ? href : null;
}

export function photoHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
