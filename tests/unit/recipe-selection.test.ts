import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { pruneSelection, runBulk, useRecipeSelection } from '@/features/recipes/recipe-selection';

describe('recipe multiple selection', () => {
  function setup(visible: string[], scope = 'h1:false') {
    return renderHook(({ ids, key }) => useRecipeSelection(ids, key), {
      initialProps: { ids: visible, key: scope },
    });
  }

  it('regression: recipes hidden by a filter change are left out of the operation', () => {
    const { result, rerender } = setup(['a', 'b', 'c']);
    act(() => {
      result.current.start();
      result.current.toggle('a');
      result.current.toggle('b');
      result.current.toggle('c');
    });
    expect(result.current.selectedIds).toEqual(['a', 'b', 'c']);

    // The search or a filter now hides "b": it must not be archived or deleted.
    rerender({ ids: ['a', 'c'], key: 'h1:false' });
    expect(result.current.selectedIds).toEqual(['a', 'c']);
    expect(result.current.selected.has('b')).toBe(false);

    // Showing it again does not select it again.
    rerender({ ids: ['a', 'b', 'c'], key: 'h1:false' });
    expect(result.current.selectedIds).toEqual(['a', 'c']);
  });

  it('clears everything when the household or the active/archived view changes', () => {
    const { result, rerender } = setup(['a', 'b']);
    act(() => {
      result.current.start();
      result.current.toggle('a');
    });
    rerender({ ids: ['a', 'b'], key: 'h1:true' });
    expect(result.current.selectedIds).toEqual([]);
    act(() => result.current.toggle('b'));
    rerender({ ids: ['a', 'b'], key: 'h2:true' });
    expect(result.current.selectedIds).toEqual([]);
  });

  it('toggles, cancels and keeps only the failed recipes after an operation', () => {
    const { result } = setup(['a', 'b', 'c']);
    act(() => {
      result.current.start();
      result.current.toggle('a');
      result.current.toggle('b');
      result.current.toggle('a');
    });
    expect(result.current.selectedIds).toEqual(['b']);
    act(() => result.current.keepOnly(['c']));
    expect(result.current.selectedIds).toEqual(['c']);
    act(() => result.current.cancel());
    expect(result.current.active).toBe(false);
    expect(result.current.selectedIds).toEqual([]);
  });

  it('pruneSelection returns the same set when nothing is hidden', () => {
    const selected = new Set(['a']);
    expect(pruneSelection(selected, ['a', 'b'])).toBe(selected);
    expect([...pruneSelection(selected, ['b'])]).toEqual([]);
  });

  it('runBulk reports partial results without stopping at the first failure', async () => {
    const result = await runBulk(['a', 'b', 'c'], async (id) => {
      if (id === 'b') throw new Error('nope');
    });
    expect(result.succeeded).toEqual(['a', 'c']);
    expect(result.failed.map((f) => f.id)).toEqual(['b']);
  });
});
