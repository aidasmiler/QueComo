import { emptyImportDraft } from './draft';
import type { PhotoSuggestion, WebImport } from './schema-org';
import { rulesTextParser, type RecipeTextParser } from './text-parser';

/**
 * Social posts (P2, ADR 0013). TikTok and YouTube publish the caption/title, author and a
 * thumbnail through their official oEmbed endpoints (no key, free); Instagram's needs a Meta app
 * token, so its posts are saved as links to complete by pasting the caption.
 */
export type SocialProvider = 'tiktok' | 'youtube' | 'instagram';

export function socialProvider(raw: string): SocialProvider | null {
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return 'youtube';
  if (/(^|\.)(instagram\.com|instagr\.am)$/.test(host)) return 'instagram';
  return null;
}

/** Providers QuéComo can read automatically. */
export const AUTOMATIC_SOCIAL: readonly SocialProvider[] = ['tiktok', 'youtube'];

export interface OEmbedData {
  title: string | null;
  authorName: string | null;
  thumbnailUrl: string | null;
  provider: string | null;
}

/**
 * The caption goes through the same text parser as a pasted recipe. It only counts as a recipe
 * when the parser finds ingredients or steps in it; otherwise (the recipe is only explained in
 * the video) the draft keeps the link to complete by hand. The thumbnail is offered as an
 * optional photo.
 */
export function draftFromOEmbed(
  data: OEmbedData,
  url: string,
  parser: RecipeTextParser = rulesTextParser,
): WebImport {
  const caption = data.title?.trim() ?? '';
  const parsed = caption ? parser.parse(caption, 'url') : null;
  const found = Boolean(parsed && (parsed.ingredients.length > 0 || parsed.steps.length > 0));
  const draft = found && parsed ? parsed : emptyImportDraft('url', caption || null);
  draft.source.url = url;
  draft.source.author = data.authorName;
  if (!found) draft.review.push({ field: 'title', reason: 'missing' });
  let photo: PhotoSuggestion | null = null;
  if (data.thumbnailUrl && /^https:\/\//i.test(data.thumbnailUrl)) {
    photo = { url: data.thumbnailUrl, origin: 'post' };
  }
  return {
    draft,
    found,
    partial: !found || !draft.ingredients.length || !draft.steps.length,
    photo,
  };
}
