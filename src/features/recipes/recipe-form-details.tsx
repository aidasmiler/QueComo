import { Plus, Trash2 } from 'lucide-react';
import { useController, useFieldArray, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Disclosure } from '@/components/ui/disclosure';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DETAIL_SECTIONS,
  sectionDomId,
  sectionHasData,
  sectionsWithData,
  summariseDetails,
  type DetailSection,
  type DetailSummary,
} from '@/domain/recipes/form-sections';
import type { EquipmentStatus } from '@/domain/recipes/equipment';
import { ChipPicker, UtensilPicker } from '@/features/catalogs/catalog-pickers';
import { useCatalog } from '@/features/catalogs/hooks';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import { SmartClassification } from './recipe-classification';
import { useClassification, type RecipeClassification } from './recipe-classification-state';
import type { RecipeFormValues } from './recipe-form-schema';

type T = ReturnType<typeof useTranslation<'recipes'>>['t'];

/** Watches only what the summaries need. */
function useDetailSummary(control: Control<RecipeFormValues>): DetailSummary {
  const values = useWatch({ control });
  return summariseDetails({
    description: values.description ?? '',
    difficulty: values.difficulty ?? '',
    activeMinutes: values.activeMinutes ?? '',
    passiveMinutes: values.passiveMinutes ?? '',
    categories: values.categories ?? [],
    tagKeys: values.tagKeys ?? [],
    equipmentStatus: values.equipmentStatus ?? 'unspecified',
    methods: (values.methods ?? []).map((m) => ({
      label: m?.label ?? '',
      utensils: m?.utensils ?? [],
    })),
    optionalUtensils: values.optionalUtensils ?? [],
    storageNotes: values.storageNotes ?? '',
    freezingNotes: values.freezingNotes ?? '',
    reheatingNotes: values.reheatingNotes ?? '',
    notes: values.notes ?? '',
    sourceUrl: values.sourceUrl ?? '',
    sourceAuthor: values.sourceAuthor ?? '',
    steps: (values.steps ?? []).map((s) => ({ body: s?.body ?? '', timer: s?.timer ?? '' })),
  });
}

function sectionSummaryText(t: T, summary: DetailSummary, section: DetailSection): string {
  if (!sectionHasData(summary, section)) return t('form.summary.empty');
  const parts: string[] = [];
  switch (section) {
    case 'description':
      if (summary.description.difficulty) {
        parts.push(t(`difficulty.${summary.description.difficulty}`));
      }
      if (summary.description.description) parts.push(t('form.summary.description'));
      break;
    case 'times':
      if (summary.times.active !== null) {
        parts.push(t('form.summary.active', { minutes: summary.times.active }));
      }
      if (summary.times.passive !== null) {
        parts.push(t('form.summary.passive', { minutes: summary.times.passive }));
      }
      break;
    case 'organisation':
      if (summary.organisation.categories) {
        parts.push(t('form.summary.categories', { count: summary.organisation.categories }));
      }
      if (summary.organisation.tags) {
        parts.push(t('form.summary.tags', { count: summary.organisation.tags }));
      }
      break;
    case 'equipment':
      if (summary.equipment.status === 'none') parts.push(t('equipment.status.none'));
      if (summary.equipment.status === 'defined') {
        parts.push(t('form.summary.methods', { count: summary.equipment.methods }));
      }
      if (summary.equipment.optional) {
        parts.push(t('form.summary.optionalUtensils', { count: summary.equipment.optional }));
      }
      break;
    case 'storage':
      if (summary.storage.storage) parts.push(t('form.storageNotes'));
      if (summary.storage.freezing) parts.push(t('form.freezingNotes'));
      if (summary.storage.reheating) parts.push(t('form.reheatingNotes'));
      break;
    case 'notes':
      if (summary.notes.notes) parts.push(t('form.summary.notes'));
      if (summary.notes.source) parts.push(t('form.summary.source'));
      break;
    case 'timers':
      parts.push(t('form.summary.timers', { count: summary.timers.count }));
      break;
  }
  return parts.join(' · ');
}

/**
 * "Añadir más detalles": one collapsible card with seven collapsible subsections. Everything in it
 * is optional; it shows which subsections hold data even while closed.
 */
export function RecipeDetails({
  control,
  open,
  onOpenChange,
  openSections,
  onToggleSection,
  classification,
  equipmentError,
  errorSections,
}: {
  control: Control<RecipeFormValues>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  openSections: ReadonlySet<DetailSection>;
  onToggleSection: (section: DetailSection, open: boolean) => void;
  classification: RecipeClassification;
  equipmentError?: string;
  errorSections: ReadonlySet<DetailSection>;
}) {
  const { t } = useTranslation('recipes');
  const summary = useDetailSummary(control);
  const filled = sectionsWithData(summary);
  const title = (section: DetailSection) => t(`form.sections.${section}`);

  return (
    <Card className="flex flex-col p-3 sm:p-4" id="recipe-details">
      <Disclosure
        headingLevel={2}
        open={open}
        onOpenChange={onOpenChange}
        title={<span className="text-lg">{t('form.moreDetails')}</span>}
        badge={<Plus aria-hidden="true" className="text-primary size-5" />}
        summary={
          filled.length
            ? t('form.moreDetailsFilled', {
                count: filled.length,
                names: filled.map(title).join(', '),
              })
            : t('form.moreDetailsHint')
        }
        contentClassName="px-0 pb-0"
      >
        <div className="divide-border/70 flex flex-col divide-y">
          {DETAIL_SECTIONS.map((section) => {
            const hasData = sectionHasData(summary, section);
            const hasError = errorSections.has(section);
            return (
              <Disclosure
                key={section}
                className="scroll-mt-24 py-1"
                open={openSections.has(section)}
                onOpenChange={(next) => onToggleSection(section, next)}
                title={<span id={sectionDomId(section)}>{title(section)}</span>}
                badge={
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      hasError ? 'bg-danger' : hasData ? 'bg-primary' : 'bg-border',
                    )}
                  />
                }
                summary={
                  hasError ? (
                    <span className="text-danger">{t('form.summary.error')}</span>
                  ) : (
                    sectionSummaryText(t, summary, section)
                  )
                }
              >
                <SectionContent
                  section={section}
                  control={control}
                  classification={classification}
                  equipmentError={equipmentError}
                />
              </Disclosure>
            );
          })}
        </div>
      </Disclosure>
    </Card>
  );
}

function SectionContent({
  section,
  control,
  classification,
  equipmentError,
}: {
  section: DetailSection;
  control: Control<RecipeFormValues>;
  classification: RecipeClassification;
  equipmentError?: string;
}) {
  switch (section) {
    case 'description':
      return <DescriptionFields control={control} />;
    case 'times':
      return <TimeFields control={control} />;
    case 'organisation':
      return (
        <div className="flex flex-col gap-5">
          <SmartClassification control={control} api={classification} embedded />
          <OrganisationFields control={control} />
        </div>
      );
    case 'equipment':
      return <EquipmentFields control={control} error={equipmentError} />;
    case 'storage':
      return <StorageFields control={control} />;
    case 'notes':
      return <NotesFields control={control} />;
    case 'timers':
      return <StepTimers control={control} />;
  }
}

type V = (key?: string) => string | undefined;

function useValidationText(): V {
  const { t } = useTranslation('recipes');
  return (key) => (key ? t(`form.validation.${key as 'minutes'}`) : undefined);
}

function useFieldError(control: Control<RecipeFormValues>, name: keyof RecipeFormValues) {
  const { fieldState } = useController({ control, name });
  return fieldState.error?.message;
}

function DescriptionFields({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const description = useController({ control, name: 'description' });
  const difficulty = useController({ control, name: 'difficulty' });
  return (
    <div className="flex flex-col gap-5">
      <Field label={t('form.description')}>
        <Textarea
          rows={2}
          placeholder={t('form.descriptionPlaceholder')}
          maxLength={2000}
          {...description.field}
        />
      </Field>
      <Field label={t('difficulty.label')}>
        <select
          className="border-border bg-surface min-h-12 w-full rounded-md border px-4 text-base sm:max-w-xs"
          {...difficulty.field}
        >
          <option value="">{t('difficulty.none')}</option>
          <option value="easy">{t('difficulty.easy')}</option>
          <option value="medium">{t('difficulty.medium')}</option>
          <option value="hard">{t('difficulty.hard')}</option>
        </select>
      </Field>
    </div>
  );
}

function TimeFields({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const v = useValidationText();
  const active = useController({ control, name: 'activeMinutes' });
  const passive = useController({ control, name: 'passiveMinutes' });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted text-sm">{t('form.timesHint')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('form.activeMinutes')} error={v(active.fieldState.error?.message)}>
          <Input inputMode="numeric" {...active.field} />
        </Field>
        <Field label={t('form.passiveMinutes')} error={v(passive.fieldState.error?.message)}>
          <Input inputMode="numeric" {...passive.field} />
        </Field>
      </div>
    </div>
  );
}

function StorageFields({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const storage = useController({ control, name: 'storageNotes' });
  const freezing = useController({ control, name: 'freezingNotes' });
  const reheating = useController({ control, name: 'reheatingNotes' });
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Field label={t('form.storageNotes')}>
        <Textarea rows={2} maxLength={1000} {...storage.field} />
      </Field>
      <Field label={t('form.freezingNotes')}>
        <Textarea rows={2} maxLength={1000} {...freezing.field} />
      </Field>
      <Field label={t('form.reheatingNotes')}>
        <Textarea rows={2} maxLength={1000} {...reheating.field} />
      </Field>
    </div>
  );
}

function NotesFields({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const v = useValidationText();
  const notes = useController({ control, name: 'notes' });
  const sourceUrl = useController({ control, name: 'sourceUrl' });
  const sourceAuthor = useController({ control, name: 'sourceAuthor' });
  const urlError = useFieldError(control, 'sourceUrl');
  return (
    <div className="flex flex-col gap-5">
      <Field label={t('form.notes')}>
        <Textarea rows={3} maxLength={4000} {...notes.field} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('form.sourceUrl')} error={v(urlError)}>
          <Input type="url" inputMode="url" autoComplete="off" {...sourceUrl.field} />
        </Field>
        <Field label={t('form.sourceAuthor')}>
          <Input maxLength={120} {...sourceAuthor.field} />
        </Field>
      </div>
    </div>
  );
}

/** Timers live apart from the step text so the basic step list stays short. */
function StepTimers({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const steps = useWatch({ control, name: 'steps' });
  const pasted = useWatch({ control, name: 'stepsPaste' });
  if (!steps.length) {
    return (
      <p className="text-fg-muted text-sm">
        {pasted.trim() ? t('form.timersNeedSplit') : t('form.timersNeedSteps')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-fg-muted text-sm">{t('form.timersHint')}</p>
      <ol className="flex flex-col gap-3">
        {steps.map((step, index) => (
          <StepTimer key={index} control={control} index={index} body={step.body} />
        ))}
      </ol>
    </div>
  );
}

function StepTimer({
  control,
  index,
  body,
}: {
  control: Control<RecipeFormValues>;
  index: number;
  body: string;
}) {
  const { t } = useTranslation('recipes');
  const v = useValidationText();
  const timer = useController({ control, name: `steps.${index}.timer` });
  return (
    <li className="flex flex-wrap items-center gap-3">
      <span
        aria-hidden="true"
        className="bg-primary-soft font-display grid size-8 shrink-0 place-items-center rounded-full text-olive-800"
      >
        {index + 1}
      </span>
      <span className="text-fg-muted min-w-0 flex-1 basis-40 truncate text-sm">
        {body.trim() || t('form.stepLine', { number: index + 1 })}
      </span>
      <Field
        label={t('form.timerFor', { number: index + 1 })}
        error={v(timer.fieldState.error?.message)}
        className="w-36 [&>label]:sr-only"
      >
        <Input inputMode="numeric" placeholder={t('form.stepTimer')} {...timer.field} />
      </Field>
    </li>
  );
}

function OrganisationFields({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const catalog = useCatalog();
  const classification = useClassification();
  const categories = useController({ control, name: 'categories' });
  const tags = useController({ control, name: 'tagKeys' });
  if (catalog.isError) return <Alert tone="error">{errorMessage(catalog.error)}</Alert>;
  if (!catalog.data) return <Skeleton className="h-40 w-full" />;
  return (
    <>
      <ChipPicker
        kind="category"
        legend={t('form.categories')}
        items={catalog.data.categories}
        value={categories.field.value}
        onChange={(next) => {
          classification?.onManualChange('category', categories.field.value, next);
          categories.field.onChange(next);
        }}
        max={20}
      />
      <ChipPicker
        kind="tag"
        legend={t('form.tags')}
        items={catalog.data.tags}
        value={tags.field.value}
        onChange={(next) => {
          classification?.onManualChange('tag', tags.field.value, next);
          tags.field.onChange(next);
        }}
        max={30}
      />
      <p className="text-fg-muted text-sm">{t('form.autoTagsHint')}</p>
    </>
  );
}

const EQUIPMENT_STATUSES: EquipmentStatus[] = ['unspecified', 'none', 'defined'];

function EquipmentFields({
  control,
  error,
}: {
  control: Control<RecipeFormValues>;
  error?: string;
}) {
  const { t } = useTranslation('recipes');
  const catalog = useCatalog();
  const status = useController({ control, name: 'equipmentStatus' });
  const methods = useFieldArray({ control, name: 'methods' });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted text-sm">{t('equipment.formHint')}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('equipment.title')}</legend>
        {EQUIPMENT_STATUSES.map((option) => (
          <label
            key={option}
            className={cn(
              'flex min-h-12 cursor-pointer items-start gap-3 rounded-md border px-4 py-3',
              status.field.value === option ? 'border-primary bg-primary-soft/40' : 'border-border',
            )}
          >
            <input
              type="radio"
              name={status.field.name}
              value={option}
              checked={status.field.value === option}
              onChange={() => status.field.onChange(option)}
              className="accent-primary mt-1 size-4"
            />
            <span>
              <span className="block font-semibold">{t(`equipment.status.${option}`)}</span>
              <span className="text-fg-muted block text-sm">
                {t(`equipment.statusHint.${option}`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      {error && <Alert tone="error">{error}</Alert>}
      {status.field.value === 'defined' &&
        (catalog.data ? (
          <ol className="flex flex-col gap-4">
            {methods.fields.map((method, index) => (
              <li
                key={method.id}
                className="border-border/70 flex flex-col gap-3 rounded-md border p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-sans text-base font-semibold">
                    {methods.fields.length > 1
                      ? t('equipment.methodNumber', { number: index + 1 })
                      : t('equipment.utensils')}
                  </h4>
                  {methods.fields.length > 1 && (
                    <Button
                      type="button"
                      variant="dangerGhost"
                      size="sm"
                      onClick={() => methods.remove(index)}
                    >
                      <Trash2 aria-hidden="true" />
                      {t('equipment.removeMethod')}
                    </Button>
                  )}
                </div>
                {methods.fields.length > 1 && <MethodLabel control={control} index={index} />}
                <MethodUtensils control={control} index={index} />
              </li>
            ))}
          </ol>
        ) : (
          <Skeleton className="h-24 w-full" />
        ))}
      {status.field.value === 'defined' && methods.fields.length < 5 && (
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() => methods.append({ label: '', utensils: [] })}
          >
            <Plus aria-hidden="true" />
            {t('equipment.addMethod')}
          </Button>
          <p className="text-fg-muted text-sm">{t('equipment.addMethodHint')}</p>
        </div>
      )}
      <OptionalUtensils control={control} />
    </div>
  );
}

function MethodLabel({ control, index }: { control: Control<RecipeFormValues>; index: number }) {
  const { t } = useTranslation('recipes');
  const label = useController({ control, name: `methods.${index}.label` });
  return (
    <Field label={t('equipment.methodLabel')} hint={t('equipment.methodLabelHint')}>
      <Input maxLength={60} {...label.field} />
    </Field>
  );
}

function MethodUtensils({ control, index }: { control: Control<RecipeFormValues>; index: number }) {
  const { t } = useTranslation('recipes');
  const catalog = useCatalog();
  const utensils = useController({ control, name: `methods.${index}.utensils` });
  if (!catalog.data) return null;
  return (
    <UtensilPicker
      label={t('equipment.utensils')}
      items={catalog.data.utensils}
      maps={catalog.data.maps.utensil}
      value={utensils.field.value}
      onChange={utensils.field.onChange}
    />
  );
}

function OptionalUtensils({ control }: { control: Control<RecipeFormValues> }) {
  const { t } = useTranslation('recipes');
  const catalog = useCatalog();
  const optional = useController({ control, name: 'optionalUtensils' });
  if (!catalog.data) return null;
  return (
    <div className="border-border/70 flex flex-col gap-2 border-t pt-4">
      <h4 className="font-sans text-base font-semibold">{t('equipment.optionalTitle')}</h4>
      <p className="text-fg-muted text-sm">{t('equipment.optionalHint')}</p>
      <UtensilPicker
        label={t('equipment.optionalTitle')}
        buttonLabel={t('equipment.chooseOptional')}
        items={catalog.data.utensils}
        maps={catalog.data.maps.utensil}
        value={optional.field.value}
        onChange={optional.field.onChange}
      />
    </div>
  );
}
