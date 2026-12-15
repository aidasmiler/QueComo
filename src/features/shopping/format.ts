import { formatQuantity } from '@/domain/recipes/quantity';
import { displayAmount, unitLabel } from '@/domain/shopping/units';

/** "1,5 kg", "3", "2 cucharadas" → amounts as shown on the list (null when there is none). */
export function formatAmount(
  quantity: number | null,
  unit: string | null,
  locale: string,
): string | null {
  if (quantity === null) return null;
  const shown = displayAmount(Number(quantity), unit);
  const value = formatQuantity(shown.quantity, shown.unit, locale);
  return shown.unit ? `${value} ${unitLabel(shown.unit, shown.quantity)}` : value;
}
