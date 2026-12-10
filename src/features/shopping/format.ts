import { formatQuantity } from '@/domain/recipes/quantity';
import { displayAmount } from '@/domain/shopping/units';

/** "1,5 kg", "3", "2 cucharada" → amounts as shown on the list (null when there is none). */
export function formatAmount(
  quantity: number | null,
  unit: string | null,
  locale: string,
): string | null {
  if (quantity === null) return null;
  const shown = displayAmount(Number(quantity), unit);
  const value = formatQuantity(shown.quantity, shown.unit, locale);
  return shown.unit ? `${value} ${shown.unit}` : value;
}
