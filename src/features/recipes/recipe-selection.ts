import { useState } from 'react';

/** Outcome of an operation run on several recipes: what worked and what failed (and why). */
export interface BulkResult {
  succeeded: string[];
  failed: { id: string; error: unknown }[];
}

/**
 * Runs `operation` on every id in parallel and reports each outcome. One failure never stops
 * the others, so the result always reflects what really happened.
 */
export async function runBulk(
  ids: readonly string[],
  operation: (id: string) => Promise<unknown>,
): Promise<BulkResult> {
  const outcomes = await Promise.allSettled(ids.map((id) => operation(id)));
  const result: BulkResult = { succeeded: [], failed: [] };
  outcomes.forEach((outcome, index) => {
    const id = ids[index] as string;
    if (outcome.status === 'fulfilled') result.succeeded.push(id);
    else result.failed.push({ id, error: outcome.reason });
  });
  return result;
}

/** Keeps only the selected ids that are still visible. Returns the same set when nothing changes. */
export function pruneSelection(
  selected: ReadonlySet<string>,
  visible: readonly string[],
): ReadonlySet<string> {
  const shown = new Set(visible);
  for (const id of selected) {
    if (!shown.has(id)) return new Set([...selected].filter((s) => shown.has(s)));
  }
  return selected;
}

/**
 * Multiple selection over the visible recipes.
 * - Recipes hidden by the search or the filters are unselected (and stay unselected if they
 *   show up again), so an operation never touches something the person cannot see.
 * - Changing `scope` (household, active vs archived) clears the whole selection.
 */
export function useRecipeSelection(visibleIds: readonly string[], scope: string) {
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [currentScope, setCurrentScope] = useState(scope);

  // Adjusting state while rendering (instead of an effect) avoids acting on stale ids.
  if (currentScope !== scope) {
    setCurrentScope(scope);
    if (selected.size) setSelected(new Set());
  } else {
    const pruned = pruneSelection(selected, visibleIds);
    if (pruned !== selected) setSelected(pruned);
  }

  return {
    active,
    selected,
    /** Ids selected and visible right now, in list order. */
    selectedIds: visibleIds.filter((id) => selected.has(id)),
    start: () => setActive(true),
    cancel: () => {
      setActive(false);
      setSelected(new Set());
    },
    toggle: (id: string) =>
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    /** After an operation: keep selected only what failed (still visible ones stay). */
    keepOnly: (ids: readonly string[]) => setSelected(new Set(ids)),
  };
}
