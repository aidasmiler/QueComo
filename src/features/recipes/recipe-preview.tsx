import { ChevronRight, Clock3, PenLine, Users } from 'lucide-react';
import { useState } from 'react';
import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { ReviewItem, ReviewReason } from '@/domain/recipes/import/draft';
import { splitIngredientLines, splitSteps } from '@/domain/recipes/paste';
import { reviewText } from './import/review-text';
import type { RecipeFormValues } from './recipe-form-schema';

/** Where a tap on the preview should take the person in the full form. */
export type PreviewTarget =
  | 'title'
  | 'baseServings'
  | 'totalMinutes'
  | `ingredients.${number}.text`
  | `steps.${number}.body`
  | 'ingredientsPaste'
  | 'stepsPaste'
  | null;

/**
 * Review on the recipe itself (redesign A): what was read, laid out as the recipe will look,
 * with the doubtful lines marked. Tapping any line opens the form right at that line.
 */
export function RecipePreview({
  control,
  ingredientMarks,
  stepMarks,
  review,
  originalText,
  photo,
  status,
  onEdit,
}: {
  control: Control<RecipeFormValues>;
  ingredientMarks: ReadonlyMap<string, ReviewReason>;
  stepMarks: ReadonlyMap<string, ReviewReason>;
  /** Doubts of the last import; line doubts are shown on their line, the rest on top. */
  review: readonly ReviewItem[];
  originalText: string | null;
  /** Suggested or chosen photo, shown as it will be (accepting it stays in the form). */
  photo?: React.ReactNode;
  /** Reading a link, an import error or the autosave state of a saved draft. */
  status?: React.ReactNode;
  onEdit: (target: PreviewTarget) => void;
}) {
  const { t } = useTranslation('recipes');
  const values = useWatch({ control }) as RecipeFormValues;
  const [showOriginal, setShowOriginal] = useState(false);
  const ingredients = [
    ...values.ingredients.map((row, index) => ({
      text: row.text,
      target: `ingredients.${index}.text` as const,
    })),
    ...splitIngredientLines(values.ingredientsPaste ?? '').map((text) => ({
      text,
      target: 'ingredientsPaste' as const,
    })),
  ].filter((row) => row.text.trim() !== '');
  const steps = [
    ...values.steps.map((row, index) => ({
      text: row.body,
      timer: row.timer,
      target: `steps.${index}.body` as const,
    })),
    ...splitSteps(values.stepsPaste ?? '').map((text) => ({
      text,
      timer: '',
      target: 'stepsPaste' as const,
    })),
  ].filter((row) => row.text.trim() !== '');
  // Line doubts are marked on the line itself; the rest (title, servings…) are listed on top.
  const notes = review
    .filter((item) => item.index === undefined && item.reason !== 'missing')
    .map((item) => reviewText(item, t));
  const title = values.title.trim();
  const marked =
    ingredients.some((row) => ingredientMarks.has(row.text)) ||
    steps.some((row) => stepMarks.has(row.text));

  return (
    <div className="flex flex-col gap-4">
      {status}
      <Card className="flex flex-col gap-5">
        {photo}
        <div className="flex flex-col gap-2">
          <LineButton onClick={() => onEdit('title')} label={t('preview.editTitle')}>
            {title ? (
              <span className="font-display text-2xl leading-tight">{title}</span>
            ) : (
              <span className="text-warning font-semibold">{t('preview.noTitle')}</span>
            )}
          </LineButton>
          <div className="flex flex-wrap gap-2">
            <Chip onClick={() => onEdit('baseServings')}>
              <Users aria-hidden="true" className="size-4" />
              {t('preview.servings', { count: Number(values.baseServings) || 1 })}
            </Chip>
            <Chip onClick={() => onEdit('totalMinutes')}>
              <Clock3 aria-hidden="true" className="size-4" />
              {values.totalMinutes.trim()
                ? t('preview.minutes', { count: Number(values.totalMinutes) })
                : t('preview.noTime')}
            </Chip>
          </div>
          <p className="text-fg-muted text-sm">
            {marked || notes.length ? t('preview.hintMarked') : t('preview.hint')}
          </p>
          {notes.length > 0 && (
            <ul className="text-fg-muted list-disc pl-5 text-sm">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </div>

        <section aria-labelledby="preview-ingredients" className="flex flex-col gap-1">
          <h2 id="preview-ingredients" className="text-xl">
            {t('form.ingredients')}
          </h2>
          {ingredients.length === 0 ? (
            <Missing onClick={() => onEdit('ingredientsPaste')}>
              {t('preview.noIngredients')}
            </Missing>
          ) : (
            <ul className="divide-border/70 flex flex-col divide-y">
              {ingredients.map((row, index) => (
                <li key={`${row.target}-${index}`}>
                  <LineButton
                    onClick={() => onEdit(row.target)}
                    label={t('preview.editLine', { line: row.text })}
                  >
                    <span>{row.text}</span>
                    <Mark reason={ingredientMarks.get(row.text)} />
                  </LineButton>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="preview-steps" className="flex flex-col gap-1">
          <h2 id="preview-steps" className="text-xl">
            {t('form.steps')}
          </h2>
          {steps.length === 0 ? (
            <Missing onClick={() => onEdit('stepsPaste')}>{t('preview.noSteps')}</Missing>
          ) : (
            <ol className="flex flex-col gap-1">
              {steps.map((row, index) => (
                <li key={`${row.target}-${index}`}>
                  <LineButton
                    onClick={() => onEdit(row.target)}
                    label={t('preview.editStep', { number: index + 1 })}
                  >
                    <span className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="bg-primary text-primary-fg font-display grid size-7 shrink-0 place-items-center rounded-full text-sm"
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        {row.text}
                        {row.timer.trim() && (
                          <span className="text-fg-muted ml-2 inline-flex items-center gap-1 text-sm">
                            <Clock3 aria-hidden="true" className="size-3.5" />
                            {t('preview.minutes', { count: Number(row.timer) })}
                          </span>
                        )}
                      </span>
                    </span>
                    <Mark reason={stepMarks.get(row.text)} />
                  </LineButton>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => onEdit(null)}>
            <PenLine aria-hidden="true" />
            {t('preview.editAll')}
          </Button>
          {originalText && (
            <Button
              type="button"
              variant="ghost"
              aria-expanded={showOriginal}
              onClick={() => setShowOriginal((v) => !v)}
            >
              {t('import.original')}
            </Button>
          )}
        </div>
        {showOriginal && originalText && (
          <p className="bg-surface max-h-64 overflow-y-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap">
            {originalText}
          </p>
        )}
      </Card>
    </div>
  );
}

function LineButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="hover:bg-surface-muted focus-visible:ring-primary -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 py-2 text-left focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">{children}</span>
      <ChevronRight aria-hidden="true" className="text-fg-muted size-4 shrink-0" />
    </button>
  );
}

function Chip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-surface-muted hover:bg-primary-soft focus-visible:ring-primary inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

function Missing({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  const { t } = useTranslation('recipes');
  return (
    <Alert tone="warning">
      <span className="flex flex-col items-start gap-2">
        {children}
        <Button type="button" size="sm" variant="secondary" onClick={onClick}>
          <PenLine aria-hidden="true" />
          {t('preview.add')}
        </Button>
      </span>
    </Alert>
  );
}

function Mark({ reason }: { reason: ReviewReason | undefined }) {
  const { t } = useTranslation('recipes');
  if (!reason || reason === 'missing' || reason === 'guessed') return null;
  return (
    <span className="bg-warning-soft text-warning self-start rounded-full px-2 py-0.5 text-xs font-semibold">
      {t(`import.mark.${reason}`)}
    </span>
  );
}
