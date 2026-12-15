import { Home, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { parseNumber } from '@/domain/recipes/quantity';
import {
  isShoppingCategory,
  SHOPPING_CATEGORIES,
  type ShoppingCategory,
} from '@/domain/shopping/categories';
import type { ItemSource } from '@/domain/shopping/generate';
import { canonicalUnit } from '@/domain/shopping/units';
import { longDay } from '@/features/planner/format';
import { errorMessage } from '@/lib/supabase/errors';
import type { ShoppingItem } from './api';
import { formatAmount } from './format';
import { useDeleteItems, useUpdateItem } from './hooks';

function sourcesOf(item: ShoppingItem): ItemSource[] {
  return Array.isArray(item.sources) ? (item.sources as unknown as ItemSource[]) : [];
}

/** Edit an item, see where its amount comes from, mark it as at home or remove it (§10). */
export function ItemSheet({ item, onClose }: { item: ShoppingItem | null; onClose: () => void }) {
  if (!item) return null;
  return <ItemSheetContent key={item.id} item={item} onClose={onClose} />;
}

function ItemSheetContent({ item, onClose }: { item: ShoppingItem; onClose: () => void }) {
  const { t, i18n } = useTranslation(['shopping', 'common', 'planner']);
  const toast = useToast();
  const update = useUpdateItem(item.list_id);
  const remove = useDeleteItems(item.list_id);
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(() =>
    item.quantity === null
      ? ''
      : new Intl.NumberFormat(i18n.language, {
          maximumFractionDigits: 3,
          useGrouping: false,
        }).format(Number(item.quantity)),
  );
  const [unit, setUnit] = useState(item.unit ?? '');
  const [category, setCategory] = useState<ShoppingCategory>(
    isShoppingCategory(item.category) ? item.category : 'other',
  );
  const [error, setError] = useState<string | null>(null);

  const current = item;
  const sources = sourcesOf(current);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('item.nameRequired'));
      return;
    }
    const parsed = quantity.trim() ? parseNumber(quantity) : null;
    if (quantity.trim() && (parsed === null || parsed <= 0)) {
      setError(t('item.quantityInvalid'));
      return;
    }
    let nextQuantity = parsed;
    let nextUnit = unit.trim() || null;
    // A generated item keeps the menu's unit when the new one is of the same kind (1 kg → 1000 g),
    // so the list can still tell what is missing after the menu changes.
    if (current.origin === 'generated' && nextQuantity !== null) {
      const typed = canonicalUnit(nextUnit);
      const stored = canonicalUnit(current.unit);
      if (typed.family === stored.family && typed.family !== 'other') {
        nextQuantity = Math.round(nextQuantity * typed.factor * 1000) / 1000;
        nextUnit = stored.unit;
      }
    }
    const amountChanged =
      nextQuantity !== (current.quantity === null ? null : Number(current.quantity)) ||
      nextUnit !== current.unit;
    try {
      await update.mutateAsync({
        id: current.id,
        patch: {
          name: trimmed,
          quantity: nextQuantity,
          unit: nextUnit,
          category,
          edited: current.edited || amountChanged || trimmed !== current.name,
        },
      });
      onClose();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={current.name}
      description={current.origin === 'generated' ? t('item.fromMenu') : t('item.addedByHand')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button loading={update.isPending} onClick={() => void save()}>
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && (
          <p role="alert" className="text-danger text-sm font-medium">
            {error}
          </p>
        )}
        <Field label={t('item.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('item.quantity')}>
            <Input
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputMode="decimal"
              maxLength={12}
            />
          </Field>
          <Field label={t('item.unit')} hint={t('item.unitHint')}>
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={30} />
          </Field>
        </div>
        <Field label={t('item.category')}>
          <select
            value={category}
            onChange={(e) => isShoppingCategory(e.target.value) && setCategory(e.target.value)}
            className="border-border bg-surface min-h-12 w-full rounded-md border px-4"
          >
            {SHOPPING_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {t(`categories.${value}`)}
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" hidden />
      </form>

      {sources.length > 0 && (
        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">{t('item.sources')}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {sources.map((source, index) => (
              <li key={`${source.entry_id}-${index}`} className="bg-surface-muted rounded-md p-3">
                <span className="font-semibold">{source.title}</span>
                <span className="text-fg-muted block">
                  {longDay(source.date, i18n.language)} ·{' '}
                  {t('item.sourceServings', {
                    count: source.servings,
                  })}
                  {source.quantity !== null &&
                    ` · ${formatAmount(source.quantity, source.unit, i18n.language) ?? ''}`}
                </span>
                <span className="text-fg-muted block italic">«{source.text}»</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-5 flex flex-col gap-1">
        <Button
          variant="ghost"
          className="justify-start"
          onClick={() => {
            update.mutate(
              {
                id: current.id,
                patch: { status: current.status === 'at_home' ? 'pending' : 'at_home' },
              },
              { onError: (err) => toast.show(errorMessage(err), 'error') },
            );
            onClose();
          }}
        >
          <Home aria-hidden="true" />
          {current.status === 'at_home' ? t('item.notAtHome') : t('item.atHome')}
        </Button>
        <Button
          variant="dangerGhost"
          className="justify-start"
          onClick={() => {
            remove.mutate([current.id], {
              onError: (err) => toast.show(errorMessage(err), 'error'),
            });
            onClose();
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('item.remove')}
        </Button>
        {current.origin === 'generated' && (
          <p className="text-fg-muted px-1 text-xs">{t('item.removeHint')}</p>
        )}
      </div>
    </Dialog>
  );
}
