import { CalendarX2, Pencil, Plus, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import type { DayGuidance } from '@/domain/activity/guidance';
import { parseTime, type Occurrence } from '@/domain/activity/occurrences';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import { longDay } from '@/features/planner/format';
import { ActivityForm } from './activity-form';
import type { OverrideFields, RoutineRow } from './api';
import { ACTIVITY_ICONS, timeRange } from './format';
import { blankValues, occurrenceValues, type ActivityFormResult } from './form-values';
import {
  useAddExtraActivity,
  useDeleteOverride,
  useRoutines,
  useSetSessionOverride,
  useUpdateExtraActivity,
  type WeekActivity,
} from './hooks';

/**
 * The person's activity for one day in the weekly menu (§114.4): what, when, whether it is the
 * usual one or a one-off, and quick one-day changes without leaving the menu.
 */
export function DayActivity({
  date,
  activity,
  compact = false,
}: {
  date: string;
  activity: WeekActivity;
  compact?: boolean;
}) {
  const { t } = useTranslation('activity');
  const [open, setOpen] = useState<Occurrence | null>(null);
  const [adding, setAdding] = useState(false);
  const list = activity.byDay.get(date) ?? [];
  const guidance = activity.guidance.get(date);
  const live = open ? (list.find((o) => o.key === open.key) ?? null) : null;

  if (activity.isPending) return null;

  return (
    <section
      aria-label={t('planner.label')}
      className={cn('flex flex-col gap-2', !compact && 'bg-accent-soft/50 rounded-lg p-3')}
    >
      {list.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {list.map((o) => (
            <li key={o.key}>
              <OccurrenceChip occurrence={o} compact={compact} onOpen={() => setOpen(o)} />
            </li>
          ))}
        </ul>
      )}
      {!compact && guidance && <DayStatusLine guidance={guidance} />}
      {compact ? (
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label={`${t('addOnce')} · ${date}`}
          className="text-fg-muted hover:bg-surface hover:text-primary grid min-h-8 place-items-center rounded-md"
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      ) : activity.enabled ? (
        <Button size="sm" variant="ghost" className="self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          {t('planner.addOnce')}
        </Button>
      ) : (
        <Link
          to="/profile/activity"
          className="text-primary self-start text-sm font-semibold underline-offset-4 hover:underline"
        >
          {t('planner.discover')}
        </Link>
      )}

      {live && <OccurrenceSheet occurrence={live} onClose={() => setOpen(null)} />}
      {adding && <ExtraForm date={date} onClose={() => setAdding(false)} />}
    </section>
  );
}

function DayStatusLine({ guidance }: { guidance: DayGuidance }) {
  const { t } = useTranslation('activity');
  if (guidance.status === 'rest') {
    return <p className="text-fg-muted text-sm">{t('planner.rest')}</p>;
  }
  if (guidance.status === 'light') {
    return <p className="text-fg-muted text-sm">{t('planner.light')}</p>;
  }
  return (
    <>
      {guidance.untimed.map((o) => (
        <p key={o.key} className="text-fg-muted text-sm">
          {t('planner.untimed', { name: o.name })}
        </p>
      ))}
    </>
  );
}

function useOccurrenceText(o: Occurrence) {
  const { t, i18n } = useTranslation('activity');
  const range = timeRange(o.start, o.duration);
  const time = range
    ? range.end
      ? t('timeRange', { start: range.start, end: range.end })
      : t('fromTime', { start: range.start })
    : t('variableTime');
  const badge =
    o.status === 'cancelled'
      ? t('planner.cancelled')
      : o.status === 'extra'
        ? t('planner.extra')
        : o.status === 'changed'
          ? o.moved && o.originalDate
            ? t('planner.moved', { day: longDay(o.originalDate, i18n.language) })
            : t('planner.changed')
          : t('planner.routine');
  return { time, badge };
}

export function OccurrenceChip({
  occurrence: o,
  compact,
  onOpen,
}: {
  occurrence: Occurrence;
  compact?: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation('activity');
  const Icon = ACTIVITY_ICONS[o.type];
  const { time, badge } = useOccurrenceText(o);
  const cancelled = o.status === 'cancelled';
  const special = o.status !== 'planned';
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="activity-chip"
      className={cn(
        'bg-surface hover:border-accent-strong flex w-full items-center gap-2 rounded-md border text-left transition-colors',
        compact ? 'min-h-10 px-2 py-1 text-xs' : 'min-h-12 px-3 py-1.5',
        special ? 'border-accent-strong/60 border-dashed' : 'border-border/70',
        cancelled && 'opacity-70',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('text-accent-strong shrink-0', compact ? 'size-3.5' : 'size-5')}
      />
      <span className="min-w-0 flex-1">
        <span className={cn('block font-semibold break-words', cancelled && 'line-through')}>
          {o.name}
        </span>
        <span className="text-fg-muted block">
          {time}
          {!compact && ` · ${t(`intensity.${o.intensity}`)}`}
        </span>
      </span>
      {(!compact || special) && (
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
            special ? 'bg-accent-soft text-accent-strong' : 'bg-surface-muted text-fg-muted',
            compact && 'sr-only',
          )}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

/** Only the fields that differ from the routine, so later routine edits still apply. */
function diffFromRoutine(result: ActivityFormResult, routine: RoutineRow | undefined) {
  const fields: OverrideFields = {
    name: result.name,
    activity_type: result.type,
    start_time: result.startTime,
    duration_minutes: result.durationMinutes,
    intensity: result.intensity,
    notes: result.notes,
  };
  if (!routine) return fields;
  const same = (a: unknown, b: unknown) => a === b;
  if (same(fields.name, routine.name)) fields.name = null;
  if (same(fields.activity_type, routine.activity_type)) fields.activity_type = null;
  if (parseTime(fields.start_time) === parseTime(routine.start_time)) fields.start_time = null;
  if (same(fields.duration_minutes, routine.duration_minutes)) fields.duration_minutes = null;
  if (same(fields.intensity, routine.intensity)) fields.intensity = null;
  if (same(fields.notes, routine.notes)) fields.notes = null;
  return fields;
}

function OccurrenceSheet({
  occurrence: o,
  onClose,
}: {
  occurrence: Occurrence;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['activity', 'common']);
  const toast = useToast();
  const routines = useRoutines();
  const setOverride = useSetSessionOverride();
  const removeOverride = useDeleteOverride();
  const updateExtra = useUpdateExtraActivity();
  const [editing, setEditing] = useState(false);
  const { time, badge } = useOccurrenceText(o);
  const routine = routines.data?.find((r) => r.id === o.routineId);
  const busy = setOverride.isPending || removeOverride.isPending;

  async function run(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      toast.show(message);
      onClose();
    } catch (error) {
      toast.show(errorMessage(error), 'error');
    }
  }

  if (editing) {
    const isExtra = o.status === 'extra';
    return (
      <ActivityForm
        mode={isExtra ? 'extra' : 'session'}
        title={o.name}
        note={isExtra ? undefined : t('session.routineNote')}
        initial={occurrenceValues(o)}
        anchorDate={o.originalDate ?? o.date}
        submitLabel={isExtra ? t('form.save') : t('form.saveOnce')}
        onSubmit={async (result) => {
          if (isExtra && o.overrideId) {
            await updateExtra.mutateAsync({
              id: o.overrideId,
              fields: {
                plan_date: result.date,
                name: result.name,
                activity_type: result.type,
                start_time: result.startTime,
                duration_minutes: result.durationMinutes,
                intensity: result.intensity,
                notes: result.notes,
              },
            });
          } else if (o.routineId && o.originalDate) {
            await setOverride.mutateAsync({
              existingId: o.overrideId,
              routineId: o.routineId,
              occurrenceDate: o.originalDate,
              status: 'changed',
              planDate: result.date,
              fields: diffFromRoutine(result, routine),
            });
          }
          toast.show(t('session.changedToast'));
          onClose();
        }}
        onClose={onClose}
      />
    );
  }

  const Icon = ACTIVITY_ICONS[o.type];
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={o.name}
      description={`${longDay(o.date, i18n.language)} · ${time}`}
    >
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 text-sm">
          <Icon aria-hidden="true" className="text-accent-strong size-5" />
          <span>
            {t(`types.${o.type}`)} · {t(`intensity.${o.intensity}`)}
          </span>
          <span className="bg-accent-soft text-accent-strong rounded-full px-2 py-0.5 text-xs font-semibold">
            {badge}
          </span>
        </p>
        {o.notes && <p className="text-fg-muted text-sm">{o.notes}</p>}
        {o.status === 'cancelled' && <p className="text-sm">{t('session.isCancelled')}</p>}
        {o.routineId && <p className="text-fg-muted text-sm">{t('session.routineNote')}</p>}

        <div className="flex flex-col gap-2">
          {o.status === 'cancelled' && o.overrideId && (
            <Button
              loading={busy}
              onClick={() =>
                void run(
                  () => removeOverride.mutateAsync(o.overrideId ?? ''),
                  t('session.restoredToast'),
                )
              }
            >
              <Undo2 aria-hidden="true" />
              {t('session.going')}
            </Button>
          )}
          {(o.status === 'planned' || o.status === 'changed') && o.routineId && o.originalDate && (
            <Button
              variant="outline"
              loading={busy}
              onClick={() =>
                void run(
                  () =>
                    setOverride.mutateAsync({
                      existingId: o.overrideId,
                      routineId: o.routineId ?? '',
                      occurrenceDate: o.originalDate ?? o.date,
                      status: 'cancelled',
                      planDate: o.originalDate ?? o.date,
                      fields: {},
                    }),
                  t('session.cancelledToast'),
                )
              }
            >
              <CalendarX2 aria-hidden="true" />
              {t('session.notGoing')}
            </Button>
          )}
          {o.status !== 'cancelled' && (
            <Button variant="outline" onClick={() => setEditing(true)} disabled={busy}>
              <Pencil aria-hidden="true" />
              {o.status === 'extra' ? t('common:actions.edit') : t('session.change')}
            </Button>
          )}
          {o.status === 'changed' && o.overrideId && (
            <Button
              variant="ghost"
              loading={busy}
              onClick={() =>
                void run(
                  () => removeOverride.mutateAsync(o.overrideId ?? ''),
                  t('session.restoredToast'),
                )
              }
            >
              <RotateCcw aria-hidden="true" />
              {t('session.restore')}
            </Button>
          )}
          {o.status === 'extra' && o.overrideId && (
            <Button
              variant="dangerGhost"
              loading={busy}
              onClick={() =>
                void run(
                  () => removeOverride.mutateAsync(o.overrideId ?? ''),
                  t('session.deletedToast'),
                )
              }
            >
              <Trash2 aria-hidden="true" />
              {t('session.delete')}
            </Button>
          )}
          {o.routineId && (
            <Link
              to="/profile/activity"
              className="text-primary mt-1 self-center text-sm font-semibold underline-offset-4 hover:underline"
            >
              {t('session.editRoutine')}
            </Link>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function ExtraForm({ date, onClose }: { date: string; onClose: () => void }) {
  const { t } = useTranslation('activity');
  const add = useAddExtraActivity();
  const toast = useToast();
  return (
    <ActivityForm
      mode="extra"
      title={t('addOnce')}
      initial={blankValues(date)}
      anchorDate={date}
      submitLabel={t('form.save')}
      onSubmit={async (r) => {
        await add.mutateAsync({
          planDate: r.date,
          name: r.name,
          activityType: r.type,
          startTime: r.startTime,
          durationMinutes: r.durationMinutes,
          intensity: r.intensity,
          notes: r.notes,
        });
        toast.show(t('session.addedToast'));
        onClose();
      }}
      onClose={onClose}
    />
  );
}
