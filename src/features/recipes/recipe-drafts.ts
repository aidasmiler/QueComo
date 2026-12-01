import { z } from 'zod';
import { recipeDraftValuesSchema, type RecipeFormValues } from './recipe-form-schema';

/**
 * Local drafts of recipes being created (§106). One per account and household, in localStorage:
 * text only (never photos), validated on read, dropped after `DRAFT_TTL_DAYS`, after saving the
 * recipe, when the person discards it and when they sign out on this device.
 */

const PREFIX = 'quecomo:recipe-draft:v1:';
export const DRAFT_TTL_DAYS = 14;

const draftSchema = z.object({
  savedAt: z.iso.datetime(),
  values: recipeDraftValuesSchema,
  dismissed: z.array(z.string().max(200)).max(200),
});

export type RecipeDraft = z.infer<typeof draftSchema>;

export function draftKey(userId: string, householdId: string): string {
  return `${PREFIX}${userId}:${householdId}`;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readDraft(
  userId: string,
  householdId: string,
  now: Date = new Date(),
): RecipeDraft | null {
  const store = storage();
  if (!store) return null;
  const key = draftKey(userId, householdId);
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    const expired =
      parsed.success &&
      now.getTime() - new Date(parsed.data.savedAt).getTime() > DRAFT_TTL_DAYS * 86_400_000;
    if (!parsed.success || expired) {
      store.removeItem(key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeDraft(
  userId: string,
  householdId: string,
  values: RecipeFormValues,
  dismissed: readonly string[],
  now: Date = new Date(),
): boolean {
  const store = storage();
  if (!store) return false;
  const draft: RecipeDraft = { savedAt: now.toISOString(), values, dismissed: [...dismissed] };
  try {
    store.setItem(draftKey(userId, householdId), JSON.stringify(draft));
    return true;
  } catch {
    // Full or blocked storage: the draft is a convenience, the form keeps working.
    return false;
  }
}

export function clearDraft(userId: string, householdId: string): void {
  try {
    storage()?.removeItem(draftKey(userId, householdId));
  } catch {
    // Nothing to do.
  }
}

/** Removes every draft of one account on this device (sign-out). */
export function clearUserDrafts(userId: string): void {
  const store = storage();
  if (!store) return;
  try {
    const prefix = `${PREFIX}${userId}:`;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    // Nothing to do.
  }
}
