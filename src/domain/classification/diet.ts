import type { DietFacts } from './rules-classifier';

/**
 * Personal diet restrictions applied to recipes (§30). A restriction is never a promise:
 * QuéComo only says a recipe is compatible when the household confirmed the diet tag, and
 * gluten-free / lactose-free are never inferred from the ingredients (allergen safety).
 */
export const DIET_RESTRICTIONS = ['vegetarian', 'vegan', 'gluten_free', 'lactose_free'] as const;
export type DietRestriction = (typeof DIET_RESTRICTIONS)[number];

export const isDietRestriction = (value: string | null | undefined): value is DietRestriction =>
  (DIET_RESTRICTIONS as readonly string[]).includes(value ?? '');

/**
 * - compatible: the diet tag is confirmed on the recipe and no ingredient contradicts it.
 * - likely: every ingredient was recognised and none contradicts it (vegetarian/vegan only).
 * - unknown: not enough information.
 * - incompatible: an ingredient contradicts it (the `term` says which line).
 */
export type DietStatus = 'compatible' | 'likely' | 'unknown' | 'incompatible';

export interface DietVerdict {
  status: DietStatus;
  /** The restriction that fails or is unconfirmed, and (incompatible) the line that breaks it. */
  restriction?: DietRestriction;
  term?: string;
}

const RANK: Record<DietStatus, number> = { incompatible: 0, unknown: 1, likely: 2, compatible: 3 };

/** Compatibility of one recipe with one restriction. `confirmed` holds the recipe's tag ids. */
export function dietStatus(
  facts: DietFacts,
  restriction: DietRestriction,
  confirmed: ReadonlySet<string>,
): DietVerdict {
  const breaking = {
    vegetarian: facts.flesh,
    vegan: facts.flesh ?? facts.animal,
    gluten_free: facts.gluten,
    lactose_free: facts.lactose,
  }[restriction];
  if (breaking) return { status: 'incompatible', restriction, term: breaking };
  const tagged =
    confirmed.has(restriction) || (restriction === 'vegetarian' && confirmed.has('vegan'));
  if (tagged) return { status: 'compatible' };
  if (restriction === 'vegetarian' && facts.known) return { status: 'likely' };
  if (restriction === 'vegan' && facts.known && !facts.classes.has('plantUnsure')) {
    return { status: 'likely' };
  }
  return { status: 'unknown', restriction };
}

/** The worst verdict over all the person's restrictions (compatible when there are none). */
export function recipeDietVerdict(
  facts: DietFacts,
  restrictions: readonly DietRestriction[],
  confirmed: ReadonlySet<string>,
): DietVerdict {
  let worst: DietVerdict = { status: 'compatible' };
  for (const restriction of restrictions) {
    const verdict = dietStatus(facts, restriction, confirmed);
    if (RANK[verdict.status] < RANK[worst.status]) worst = verdict;
  }
  return worst;
}
