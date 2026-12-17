import { Lock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/shared/page-header';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { DEFAULT_MEAL_TIMES } from '@/domain/activity/guidance';
import { formatTime, isActivityType, parseTime } from '@/domain/activity/occurrences';
import { MEAL_SLOTS, today as todayIso, type MealSlot } from '@/domain/planner/week';
import { errorMessage } from '@/lib/supabase/errors';
import { ActivityForm, type ActivityFormResult } from './activity-form';
import type { RoutineInput, RoutineRow } from './api';
import { ACTIVITY_ICONS, formatWeekdays, timeRange } from './format';
import { blankValues, routineValues } from './form-values';
import { useCurrentUser } from '@/features/auth/auth-context';
import {
  useActivityRealtime,
  useCurrentRoutines,
  useEndRoutine,
  useMealTimes,
  useSaveMealTimes,
  useSaveRoutine,
} from './hooks';

const toInput = (r: ActivityFormResult, paused: boolean): RoutineInput => ({
  name: r.name,
  activityType: r.type,
  weekdays: r.weekdays,
  startTime: r.startTime,
  durationMinutes: r.durationMinutes,
  intensity: r.intensity,
  notes: r.notes,
  paused,
});

/** Profile → Physical activity: the person's usual routine and meal times (§114.2). */
export function ActivityPage() {
  const { t } = useTranslation(['activity', 'common']);
  const user = useCurrentUser();
  useActivityRealtime(user.id);
  const routines = useCurrentRoutines();
  const [editing, setEditing] = useState<RoutineRow | 'new' | null>(null);
  const now = todayIso();

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} backTo="/profile" />
      <div className="flex max-w-2xl flex-col gap-8">
        <p className="text-fg-muted flex items-start gap-2 text-sm">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t('privacy')}
        </p>

        <section className="flex flex-col gap-3">
          {routines.isPending ? (
            <Skeleton className="h-32" />
          ) : routines.isError ? (
            <Alert tone="error">{errorMessage(routines.error)}</Alert>
          ) : routines.current.length === 0 ? (
            <Card className="flex flex-col gap-2">
              <h2 className="text-xl">{t('empty.title')}</h2>
              <p className="text-fg-muted">{t('empty.body')}</p>
            </Card>
          ) : (
            <ul className="divide-border/70 border-border/70 bg-surface shadow-card divide-y overflow-hidden rounded-lg border">
              {routines.current.map((routine) => (
                <li key={routine.id}>
                  <RoutineRowButton routine={routine} today={now} onOpen={setEditing} />
                </li>
              ))}
            </ul>
          )}
          <Button className="self-start" onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            {t('add')}
          </Button>
        </section>

        <MealTimesSection />
      </div>

      {editing && (
        <RoutineDialog
          key={editing === 'new' ? 'new' : editing.id}
          routine={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function RoutineRowButton({
  routine,
  today,
  onOpen,
}: {
  routine: RoutineRow;
  today: string;
  onOpen: (routine: RoutineRow) => void;
}) {
  const { t, i18n } = useTranslation('activity');
  const type = isActivityType(routine.activity_type) ? routine.activity_type : 'other';
  const Icon = ACTIVITY_ICONS[type];
  const paused = routine.paused_from !== null && routine.paused_from <= today;
  const range = timeRange(parseTime(routine.start_time), routine.duration_minutes);
  const days =
    routine.weekdays.length === 7 ? t('everyDay') : formatWeekdays(routine.weekdays, i18n.language);
  const time = range
    ? range.end
      ? t('timeRange', { start: range.start, end: range.end })
      : t('fromTime', { start: range.start })
    : t('variableTime');
  return (
    <button
      type="button"
      onClick={() => onOpen(routine)}
      className="hover:bg-surface-muted/70 flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left"
    >
      <span className="bg-primary-soft text-primary grid size-10 shrink-0 place-items-center rounded-full">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words">{routine.name}</span>
        <span className="text-fg-muted block text-sm first-letter:uppercase">
          {days} · {time} · {t(`intensity.${routine.intensity as 'low'}`)}
        </span>
      </span>
      {paused && (
        <span className="bg-surface-muted text-fg-muted rounded-full px-2.5 py-1 text-xs font-semibold">
          {t('paused')}
        </span>
      )}
    </button>
  );
}

function RoutineDialog({ routine, onClose }: { routine: RoutineRow | null; onClose: () => void }) {
  const { t } = useTranslation(['activity', 'common']);
  const save = useSaveRoutine();
  const end = useEndRoutine();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const now = todayIso();
  const paused = routine?.paused_from != null && routine.paused_from <= now;
  // A routine paused from a future date is shown as running until then.
  const initial = routine ? routineValues(routine, now) : blankValues(now);

  const togglePause = async () => {
    if (!routine) return;
    try {
      await save.mutateAsync({
        id: routine.id,
        values: {
          name: routine.name,
          activityType: isActivityType(routine.activity_type) ? routine.activity_type : 'other',
          weekdays: routine.weekdays,
          startTime: routine.start_time,
          durationMinutes: routine.duration_minutes,
          intensity: initial.intensity,
          notes: routine.notes,
          paused: !paused,
        },
      });
      toast.show(t(paused ? 'resumedToast' : 'pausedToast'));
      onClose();
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  };

  return (
    <>
      <ActivityForm
        mode="routine"
        title={routine ? t('edit') : t('add')}
        initial={initial}
        anchorDate={now}
        submitLabel={t('form.save')}
        extraActions={
          routine ? (
            <div className="flex flex-1 gap-2">
              <Button
                variant="outline"
                type="button"
                onClick={() => void togglePause()}
                disabled={save.isPending}
              >
                {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                {paused ? t('resume') : t('pause')}
              </Button>
              <Button
                variant="dangerGhost"
                type="button"
                onClick={() => setConfirming(true)}
                aria-label={t('common:actions.delete')}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          ) : undefined
        }
        onSubmit={async (result) => {
          await save.mutateAsync({ id: routine?.id ?? null, values: toInput(result, paused) });
          toast.show(t('savedToast'));
          onClose();
        }}
        onClose={onClose}
      />
      {routine && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={t('deleteTitle', { name: routine.name })}
          description={t('deleteBody')}
          confirmLabel={t('common:actions.delete')}
          onConfirm={async () => {
            try {
              await end.mutateAsync(routine.id);
              toast.show(t('deletedToast'));
              onClose();
            } catch (error) {
              toast.show(errorMessage(error), 'error');
            }
          }}
        />
      )}
    </>
  );
}

function MealTimesSection() {
  const { t } = useTranslation(['activity', 'planner']);
  const mealTimes = useMealTimes();
  const save = useSaveMealTimes();
  const toast = useToast();
  const [draft, setDraft] = useState<Partial<Record<MealSlot, string>>>({});

  const current = (slot: MealSlot) =>
    draft[slot] ??
    (mealTimes.data?.[slot]
      ? mealTimes.data[slot].slice(0, 5)
      : formatTime(DEFAULT_MEAL_TIMES[slot]));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const values = Object.fromEntries(
      MEAL_SLOTS.map((slot) => [slot, parseTime(current(slot)) === null ? null : current(slot)]),
    ) as Record<MealSlot, string | null>;
    try {
      await save.mutateAsync(values);
      setDraft({});
      toast.show(t('mealTimes.saved'));
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl">{t('mealTimes.title')}</h2>
      <p className="text-fg-muted text-sm">{t('mealTimes.intro')}</p>
      {mealTimes.isPending ? (
        <Skeleton className="h-28" />
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {MEAL_SLOTS.map((slot) => (
              <Field key={slot} label={t(`planner:slots.${slot}`)}>
                <Input
                  type="time"
                  step={300}
                  value={current(slot)}
                  onChange={(e) => setDraft((d) => ({ ...d, [slot]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
          <Button type="submit" variant="secondary" className="self-start" loading={save.isPending}>
            {t('mealTimes.save')}
          </Button>
        </form>
      )}
    </section>
  );
}
