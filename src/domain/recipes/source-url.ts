/**
 * Validates and normalises the "Enlace" of a recipe's source. Accepts what people paste
 * ("https://…", "http://…", "www.ejemplo.com/receta", "ejemplo.com/receta") and returns the
 * canonical https/http URL, or `null` when it is not a usable web address.
 */
const LABEL = /^(?!-)[a-z0-9¡-￿-]{1,63}(?<!-)$/i;
const TLD = /^(?:[a-z¡-￿]{2,63}|xn--[a-z0-9-]{1,59})$/i;

export function normaliseSourceUrl(input: string): string | null {
  const text = input.trim();
  if (text === '' || /\s/.test(text)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  if (hasScheme && !/^https?:\/\/[^/]/i.test(text)) return null;
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((l) => !LABEL.test(l))) return null;
  if (!TLD.test(labels[labels.length - 1] ?? '')) return null;
  return url.toString();
}
