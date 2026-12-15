import { CalendarPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { today, type MealSlot } from '@/domain/planner/week';
import { errorMessage } from '@/lib/supabase/errors';
import { longDay } from './format';
import { useAddEntries } from './hooks';
import { ServingsStepper, SlotPicker } from './slot-picker';

/** "Añadir al menú" from a recipe: pick a day and meal, keep the servings being viewed. */
export function AddToMenuButton({
  recipe,
  servings: initialServings,
}: {
  recipe: { id: string; household_id: string; title: string; archived_at: string | null };
  servings: number;
}) {
  const { t, i18n } = useTranslation(['planner', 'common']);
  const add = useAddEntries();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<{ date: string; slot: MealSlot }>({
    date: today(),
    slot: 'dinner',
  });
  const [servings, setServings] = useState(initialServings);

  if (recipe.archived_at) return null;

  async function confirm() {
    try {
      await add.mutateAsync([
        {
          // Always the recipe's own household: a menu can only hold recipes of its household.
          household_id: recipe.household_id,
          plan_date: target.date,
          meal_slot: target.slot,
          kind: 'recipe',
          recipe_id: recipe.id,
          title: recipe.title,
          servings,
          position: 100,
        },
      ]);
      setOpen(false);
      toast.show(
        t('addToMenu.done', {
          day: longDay(target.date, i18n.language),
          meal: t(`slots.${target.slot}`).toLowerCase(),
        }),
      );
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setServings(initialServings);
          setOpen(true);
        }}
      >
        <CalendarPlus aria-hidden="true" />
        {t('addToMenu.button')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('addToMenu.title')}
        description={recipe.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button loading={add.isPending} onClick={() => void confirm()}>
              {t('addToMenu.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <SlotPicker date={target.date} slot={target.slot} onChange={setTarget} />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{t('entry.servings')}</span>
            <ServingsStepper value={servings} onChange={setServings} />
          </div>
        </div>
      </Dialog>
    </>
  );
}
