import { BookOpen, Copy, MoveRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { isMealSlot, type MealSlot } from '@/domain/planner/week';
import { errorMessage } from '@/lib/supabase/errors';
import type { MealPlanEntry } from './api';
import { longDay } from './format';
import { useAddEntries, useDeleteEntries, useHouseholdId, useUpdateEntry } from './hooks';
import { ServingsStepper, SlotPicker } from './slot-picker';

type Mode = 'menu' | 'move' | 'copy';

/** Everything you can do with a planned dish, in one sheet (no drag and drop needed, §28). */
export function EntrySheet({
  entry,
  onClose,
}: {
  entry: MealPlanEntry | null;
  onClose: () => void;
}) {
  if (!entry) return null;
  return <EntrySheetContent key={entry.id} entry={entry} onClose={onClose} />;
}

function EntrySheetContent({ entry, onClose }: { entry: MealPlanEntry; onClose: () => void }) {
  const { t, i18n } = useTranslation(['planner', 'common']);
  const householdId = useHouseholdId();
  const update = useUpdateEntry();
  const add = useAddEntries();
  const remove = useDeleteEntries();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('menu');
  const [servings, setServings] = useState<number | null>(
    entry.servings === null ? null : Number(entry.servings),
  );
  const [target, setTarget] = useState<{ date: string; slot: MealSlot } | null>(
    isMealSlot(entry.meal_slot) ? { date: entry.plan_date, slot: entry.meal_slot } : null,
  );

  const current = entry;

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      onClose();
      toast.show(success);
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  const changedServings =
    servings !== null && current.servings !== null && servings !== Number(current.servings);

  const busy = update.isPending || add.isPending || remove.isPending;

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={current.title}
      description={
        isMealSlot(current.meal_slot)
          ? `${longDay(current.plan_date, i18n.language)} · ${t(`slots.${current.meal_slot}`)}`
          : undefined
      }
      footer={
        mode === 'menu' ? (
          changedServings ? (
            <Button
              loading={update.isPending}
              onClick={() =>
                void run(
                  () => update.mutateAsync({ id: current.id, patch: { servings } }),
                  t('entry.servingsSaved'),
                )
              }
            >
              {t('entry.saveServings')}
            </Button>
          ) : undefined
        ) : (
          <>
            <Button variant="ghost" onClick={() => setMode('menu')} disabled={busy}>
              {t('common:actions.back')}
            </Button>
            <Button
              loading={busy}
              disabled={!target}
              onClick={() => {
                if (!target) return;
                if (mode === 'move') {
                  void run(
                    () =>
                      update.mutateAsync({
                        id: current.id,
                        patch: { plan_date: target.date, meal_slot: target.slot },
                      }),
                    t('entry.moved', { day: longDay(target.date, i18n.language) }),
                  );
                } else {
                  void run(
                    () =>
                      add.mutateAsync([
                        {
                          household_id: householdId,
                          plan_date: target.date,
                          meal_slot: target.slot,
                          kind: current.kind === 'recipe' ? 'recipe' : 'text',
                          recipe_id: current.recipe_id,
                          title: current.title,
                          servings: servings ?? current.servings,
                          notes: current.notes,
                        },
                      ]),
                    t('entry.copied', { day: longDay(target.date, i18n.language) }),
                  );
                }
              }}
            >
              {mode === 'move' ? t('entry.moveHere') : t('entry.copyHere')}
            </Button>
          </>
        )
      }
    >
      {mode === 'menu' ? (
        <div className="flex flex-col gap-5">
          {servings !== null && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">{t('entry.servings')}</span>
              <ServingsStepper value={servings} onChange={setServings} disabled={busy} />
            </div>
          )}
          {current.kind === 'recipe' && !current.recipe_id && (
            <p className="text-fg-muted text-sm">{t('entry.recipeDeleted')}</p>
          )}
          <div className="flex flex-col gap-1">
            {current.recipe_id && (
              <Button asChild variant="ghost" className="justify-start">
                <Link to={`/recipes/${current.recipe_id}`}>
                  <BookOpen aria-hidden="true" />
                  {t('entry.openRecipe')}
                </Link>
              </Button>
            )}
            <Button variant="ghost" className="justify-start" onClick={() => setMode('move')}>
              <MoveRight aria-hidden="true" />
              {t('entry.move')}
            </Button>
            <Button variant="ghost" className="justify-start" onClick={() => setMode('copy')}>
              <Copy aria-hidden="true" />
              {t('entry.copy')}
            </Button>
            <Button
              variant="dangerGhost"
              className="justify-start"
              loading={remove.isPending}
              onClick={() => {
                const snapshot = current;
                void (async () => {
                  try {
                    await remove.mutateAsync([snapshot.id]);
                    onClose();
                    toast.show(t('entry.removed', { title: snapshot.title }), 'success', {
                      action: {
                        label: t('undo'),
                        onClick: () =>
                          void add.mutateAsync([
                            {
                              household_id: snapshot.household_id,
                              plan_date: snapshot.plan_date,
                              meal_slot: snapshot.meal_slot as MealSlot,
                              kind: snapshot.kind === 'recipe' ? 'recipe' : 'text',
                              recipe_id: snapshot.recipe_id,
                              title: snapshot.title,
                              servings: snapshot.servings,
                              position: snapshot.position,
                              notes: snapshot.notes,
                            },
                          ]),
                      },
                    });
                  } catch (error) {
                    toast.show(errorMessage(error), 'error');
                  }
                })();
              }}
            >
              <Trash2 aria-hidden="true" />
              {t('entry.remove')}
            </Button>
          </div>
        </div>
      ) : (
        target && <SlotPicker date={target.date} slot={target.slot} onChange={setTarget} />
      )}
    </Dialog>
  );
}
