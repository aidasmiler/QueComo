import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { useActiveHousehold } from '@/features/households/active-household';
import { queryKeys } from '@/lib/query/keys';
import { updateImportDraft, type ImportDraftRow } from '../api';
import type { RecipeFormValues } from '../recipe-form-schema';

/** Pause after the last change before saving the draft in Supabase. */
const SAVE_DELAY_MS = 800;

export type AutosaveState = 'saved' | 'pending' | 'saving' | 'error';
type Patch = Parameters<typeof updateImportDraft>[1];

/**
 * Keeps a saved import draft up to date while the person reviews it: every change is written
 * (debounced, one request at a time, the latest content always wins) and pending changes are
 * written right away when the page is hidden (app sent to the background, tab closed).
 */
export function useDraftAutosave(
  form: UseFormReturn<RecipeFormValues>,
  draft: Pick<ImportDraftRow, 'id'> | null,
  buildPatch: () => Patch,
) {
  const qc = useQueryClient();
  const { active } = useActiveHousehold();
  const [state, setState] = useState<AutosaveState>('saved');
  const build = useRef(buildPatch);
  useEffect(() => {
    build.current = buildPatch;
  });
  const runtime = useRef({
    timer: undefined as number | undefined,
    inFlight: null as Promise<void> | null,
    again: false,
    stopped: false,
  });
  const draftId = draft?.id ?? null;
  const householdId = active?.id ?? null;

  const run = useCallback((): Promise<void> => {
    const r = runtime.current;
    r.timer = undefined;
    if (!draftId || r.stopped) return Promise.resolve();
    if (r.inFlight) {
      r.again = true;
      return r.inFlight;
    }
    const loop = async () => {
      do {
        r.again = false;
        setState('saving');
        try {
          await updateImportDraft(draftId, build.current());
        } catch {
          setState('error');
          return;
        }
      } while (r.again && !r.stopped);
      setState('saved');
      if (householdId) void qc.invalidateQueries({ queryKey: queryKeys.importDrafts(householdId) });
    };
    r.inFlight = loop().finally(() => {
      r.inFlight = null;
    });
    return r.inFlight;
  }, [draftId, householdId, qc]);

  const schedule = useCallback(() => {
    const r = runtime.current;
    if (!draftId || r.stopped) return;
    window.clearTimeout(r.timer);
    setState('pending');
    r.timer = window.setTimeout(() => void run(), SAVE_DELAY_MS);
  }, [draftId, run]);

  /** Writes what is pending now and waits for it (e.g. before leaving the page). */
  const flush = useCallback(async () => {
    const r = runtime.current;
    if (r.timer !== undefined) {
      window.clearTimeout(r.timer);
      await run();
    }
    while (r.inFlight) await r.inFlight;
  }, [run]);

  /** No more writes (the draft became a recipe or was discarded). */
  const stop = useCallback(() => {
    const r = runtime.current;
    r.stopped = true;
    window.clearTimeout(r.timer);
    r.timer = undefined;
  }, []);

  /** Writes again after a failed confirmation (the draft still exists). */
  const resume = useCallback(() => {
    runtime.current.stopped = false;
  }, []);

  useEffect(() => {
    if (!draftId) return;
    const unsubscribe = form.subscribe({ formState: { values: true }, callback: schedule });
    const flushPending = () => {
      if (runtime.current.timer !== undefined) void flush();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      unsubscribe();
      window.removeEventListener('pagehide', flushPending);
      document.removeEventListener('visibilitychange', onHidden);
      flushPending();
    };
  }, [draftId, form, schedule, flush]);

  return { state, schedule, flush, stop, resume, retry: run };
}
