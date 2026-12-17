import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  ACTIVITY_TYPES,
  INTENSITIES,
  MAX_MOVE_DAYS,
  parseTime,
  WEEKDAYS,
} from '@/domain/activity/occurrences';
import { addDays } from '@/domain/planner/week';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import { ACTIVITY_ICONS, weekdayNames } from './format';
import { toResult, type ActivityFormResult, type ActivityFormValues } from './form-values';

export type { ActivityFormResult, ActivityFormValues };

export type ActivityFormMode = 'routine' | 'extra' | 'session';

const MAX_DURATION = 600;

function schema(mode: ActivityFormMode, anchorDate: string) {
  const min = addDays(anchorDate, -MAX_MOVE_DAYS);
  const max = addDays(anchorDate, MAX_MOVE_DAYS);
  return z
    .object({
      type: z.enum(ACTIVITY_TYPES),
      name: z.string().trim().max(60, 'name'),
      weekdays: z.array(z.number().int().min(1).max(7)),
      date: z.string(),
      variable: z.boolean(),
      start: z.string(),
      end: z.string(),
      intensity: z.enum(INTENSITIES),
      notes: z.string().trim().max(300),
    })
    .superRefine((v, ctx) => {
      if (mode === 'routine' && v.weekdays.length === 0) {
        ctx.addIssue({ code: 'custom', path: ['weekdays'], message: 'days' });
      }
      if (mode === 'session' && (v.date < min || v.date > max)) {
        ctx.addIssue({ code: 'custom', path: ['date'], message: 'date' });
      }
      if (mode === 'extra' && !v.date) {
        ctx.addIssue({ code: 'custom', path: ['date'], message: 'date' });
      }
      if (v.variable) return;
      const start = parseTime(v.start);
      if (start === null) {
        ctx.addIssue({ code: 'custom', path: ['start'], message: 'start' });
        return;
      }
      const end = parseTime(v.end);
      if (v.end && (end === null || end - start < 5 || end - start > MAX_DURATION)) {
        ctx.addIssue({ code: 'custom', path: ['end'], message: 'end' });
      }
    });
}

const chip = (selected: boolean) =>
  cn(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors',
    selected
      ? 'border-primary bg-primary text-primary-fg'
      : 'border-border bg-surface text-fg hover:bg-surface-muted',
  );

/**
 * One short form for a routine, a one-off activity or a one-day change. Phone first: type and
 * days are chips, times are native pickers, notes stay folded.
 */
export function ActivityForm({
  mode,
  title,
  initial,
  anchorDate,
  submitLabel,
  note,
  extraActions,
  onSubmit,
  onClose,
}: {
  mode: ActivityFormMode;
  title: string;
  initial: ActivityFormValues;
  /** For a session: its original date (moves are limited around it). */
  anchorDate: string;
  submitLabel: string;
  note?: string;
  extraActions?: React.ReactNode;
  onSubmit: (result: ActivityFormResult) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['activity', 'common']);
  const [notesOpen, setNotesOpen] = useState(initial.notes !== '');
  const [failure, setFailure] = useState<unknown>(null);
  const form = useForm<ActivityFormValues>({
    resolver: zodResolver(schema(mode, anchorDate)),
    defaultValues: initial,
  });
  const { errors, isSubmitting } = form.formState;
  const variable = useWatch({ control: form.control, name: 'variable' });
  const type = useWatch({ control: form.control, name: 'type' });
  const days = weekdayNames(i18n.language);
  const longDays = weekdayNames(i18n.language, 'long');
  const err = (key: string | undefined) => (key ? t(`form.errors.${key as 'days'}`) : undefined);

  const submit = form.handleSubmit(async (values) => {
    setFailure(null);
    try {
      await onSubmit(toResult(values, t(`types.${values.type}`)));
    } catch (error) {
      setFailure(error);
    }
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={title}
      description={note}
      footer={
        <>
          {extraActions}
          <Button type="submit" form="activity-form" loading={isSubmitting}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="activity-form" onSubmit={submit} className="flex flex-col gap-5" noValidate>
        {failure !== null && <Alert tone="error">{errorMessage(failure)}</Alert>}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('form.type')}</legend>
          <Controller
            control={form.control}
            name="type"
            render={({ field }) => (
              <div className="grid grid-cols-2 gap-2">
                {ACTIVITY_TYPES.map((value) => {
                  const Icon = ACTIVITY_ICONS[value];
                  const selected = field.value === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => field.onChange(value)}
                      className={cn(chip(selected), 'justify-start rounded-md text-left')}
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      <span className="min-w-0 leading-tight">{t(`types.${value}`)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          />
        </fieldset>

        <Field label={t('form.name')} hint={t('form.nameHint')} error={err(errors.name?.message)}>
          <Input
            maxLength={60}
            autoComplete="off"
            placeholder={t('form.namePlaceholder', { example: t(`types.${type}`) })}
            {...form.register('name')}
          />
        </Field>

        {mode === 'routine' ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{t('form.days')}</legend>
            <Controller
              control={form.control}
              name="weekdays"
              render={({ field }) => (
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAYS.map((day) => {
                    const selected = field.value.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        aria-label={longDays[day - 1]}
                        onClick={() =>
                          field.onChange(
                            selected
                              ? field.value.filter((d) => d !== day)
                              : [...field.value, day].sort((a, b) => a - b),
                          )
                        }
                        className={cn(chip(selected), 'px-0 capitalize')}
                      >
                        {days[day - 1]}
                      </button>
                    );
                  })}
                </div>
              )}
            />
            {errors.weekdays && (
              <p role="alert" className="text-danger text-sm font-medium">
                {err('days')}
              </p>
            )}
          </fieldset>
        ) : (
          <Field label={t('form.date')} error={err(errors.date?.message)}>
            <Input
              type="date"
              {...(mode === 'session'
                ? {
                    min: addDays(anchorDate, -MAX_MOVE_DAYS),
                    max: addDays(anchorDate, MAX_MOVE_DAYS),
                  }
                : {})}
              {...form.register('date')}
            />
          </Field>
        )}

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={t('form.start')}
              error={variable ? undefined : err(errors.start?.message)}
            >
              <Input type="time" step={300} disabled={variable} {...form.register('start')} />
            </Field>
            <Field label={t('form.end')} error={variable ? undefined : err(errors.end?.message)}>
              <Input type="time" step={300} disabled={variable} {...form.register('end')} />
            </Field>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input
              type="checkbox"
              className="accent-primary size-5"
              {...form.register('variable')}
            />
            {t('form.variable')}
          </label>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">{t('intensity.label')}</legend>
          <Controller
            control={form.control}
            name="intensity"
            render={({ field }) => (
              <div className="grid grid-cols-3 gap-2">
                {INTENSITIES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={field.value === value}
                    onClick={() => field.onChange(value)}
                    className={chip(field.value === value)}
                  >
                    {field.value === value && <Check aria-hidden="true" className="size-4" />}
                    {t(`intensity.${value}`)}
                  </button>
                ))}
              </div>
            )}
          />
        </fieldset>

        <Disclosure title={t('form.notes')} open={notesOpen} onOpenChange={setNotesOpen}>
          <Input
            aria-label={t('form.notes')}
            maxLength={300}
            placeholder={t('form.notesPlaceholder')}
            {...form.register('notes')}
          />
        </Disclosure>
      </form>
    </Dialog>
  );
}
