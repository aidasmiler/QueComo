/**
 * What the list should tell people about an item after the menu changed (PRODUCT_SPEC §10.3).
 * Pure, no I/O.
 */

import { canonicalUnit } from './units';

export interface ShoppingItemState {
  origin: string;
  merge_key: string | null;
  status: string;
  edited: boolean;
  quantity: number | null;
  unit: string | null;
  generated_quantity: number | null;
  sources: unknown;
}

export type ItemNotice =
  /** Bought (or at home) but the menu now needs more: show what is still missing. */
  | { kind: 'missing'; quantity: number; unit: string | null }
  /** Someone changed the amount by hand and the menu now asks for a different one. */
  | { kind: 'menu_differs'; quantity: number; unit: string | null }
  /** Generated from the menu but no longer in it: kept because it was bought or edited. */
  | { kind: 'not_in_menu' }
  | null;

function hasSources(sources: unknown): boolean {
  return Array.isArray(sources) && sources.length > 0;
}

export function itemNotice(item: ShoppingItemState): ItemNotice {
  if (item.origin !== 'generated') return null;
  if (!hasSources(item.sources)) return { kind: 'not_in_menu' };
  const generated = item.generated_quantity;
  if (generated === null || item.quantity === null) return null;
  // Amounts are compared only in the unit the menu used (g, ml, plain units or the same unit).
  const family = item.merge_key?.split('|').at(-1) ?? '';
  const canonical = canonicalUnit(item.unit);
  const key = canonical.family === 'other' ? `x:${canonical.unit ?? ''}` : (canonical.unit ?? 'u');
  if (key !== family) return null;
  const menuUnit = canonical.unit;
  const have = item.quantity * canonical.factor;
  if (item.status !== 'pending') {
    const missing = Math.round((generated - have) * 1000) / 1000;
    return missing > 0 ? { kind: 'missing', quantity: missing, unit: menuUnit } : null;
  }
  if (item.edited && Math.abs(generated - have) > 0.0005) {
    return { kind: 'menu_differs', quantity: generated, unit: menuUnit };
  }
  return null;
}
