import { ClipboardPaste, FileText, Mic, Square, Undo2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { Textarea } from '@/components/ui/input';
import type { ImportMethod, RecipeImportDraft, ReviewItem } from '@/domain/recipes/import/draft';
import {
  MAX_IMPORT_TEXT,
  rulesTextParser,
  type RecipeTextParser,
} from '@/domain/recipes/import/text-parser';
import type { ImportTarget } from './apply-draft';
import { useDictation } from './use-dictation';

/**
 * Entry point of §107: paste the whole recipe or dictate it. Both produce the common draft with
 * the same parser, and the parent fills the simplified form with it (nothing is saved here).
 */
export function TextImportEntry({
  onDraft,
  parser = rulesTextParser,
}: {
  onDraft: (draft: RecipeImportDraft) => void;
  parser?: RecipeTextParser;
}) {
  const { t, i18n } = useTranslation('recipes');
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<ImportMethod>('text');
  const [text, setText] = useState('');
  const textArea = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const dictation = useDictation(i18n.language, (words) =>
    setText((current) => {
      const joined = current && !/\s$/.test(current) ? `${current} ${words}` : current + words;
      return joined.slice(0, MAX_IMPORT_TEXT);
    }),
  );
  const listening = dictation.status === 'listening';

  const openWith = (next: ImportMethod) => {
    setMethod(next);
    setOpen(true);
    // Started from the tap itself: browsers only ask for the microphone after a user gesture.
    if (next === 'dictation' && dictation.supported) dictation.start();
  };

  const close = (next: boolean) => {
    if (!next) dictation.stop();
    setOpen(next);
  };

  const apply = () => {
    dictation.stop();
    onDraft(parser.parse(text, method));
    setText('');
    setOpen(false);
  };

  return (
    <Card className="flex flex-col gap-3" role="region" aria-labelledby="recipe-import-title">
      <div className="flex items-start gap-3">
        <FileText aria-hidden="true" className="text-primary mt-0.5 size-5 shrink-0" />
        <div className="min-w-0">
          <h2 id="recipe-import-title" className="font-sans text-base font-semibold">
            {t('import.entryTitle')}
          </h2>
          <p className="text-fg-muted text-sm">{t('import.entryBody')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => openWith('text')}>
          <ClipboardPaste aria-hidden="true" />
          {t('import.paste')}
        </Button>
        <Button type="button" variant="secondary" onClick={() => openWith('dictation')}>
          <Mic aria-hidden="true" />
          {t('import.dictate')}
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={close}
        title={method === 'dictation' ? t('import.dictateTitle') : t('import.pasteTitle')}
        description={
          method === 'dictation' ? t('import.dictateDescription') : t('import.pasteDescription')
        }
        footer={
          <Button type="button" disabled={text.trim() === ''} onClick={apply}>
            {t('import.fill')}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {method === 'dictation' && (
            <DictationControls
              dictation={dictation}
              onFocusText={() => textArea.current?.focus()}
            />
          )}
          <Textarea
            ref={textArea}
            aria-label={t('import.textLabel')}
            aria-describedby={hintId}
            placeholder={
              method === 'dictation' ? t('import.dictatePlaceholder') : t('import.pastePlaceholder')
            }
            rows={method === 'dictation' ? 7 : 10}
            maxLength={MAX_IMPORT_TEXT}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {listening && dictation.interim && (
            <p className="text-fg-muted text-sm italic">{dictation.interim}</p>
          )}
          <p id={hintId} className="text-fg-muted text-sm">
            {method === 'dictation' ? t('import.dictateHint') : t('import.pasteHint')}
          </p>
          {method === 'dictation' && <p className="text-fg-muted text-xs">{t('import.privacy')}</p>}
        </div>
      </Dialog>
    </Card>
  );
}

function DictationControls({
  dictation,
  onFocusText,
}: {
  dictation: ReturnType<typeof useDictation>;
  onFocusText: () => void;
}) {
  const { t } = useTranslation('recipes');
  const listening = dictation.status === 'listening';
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (!dictation.supported) {
    return (
      <Alert tone="info">
        <span className="flex flex-col items-start gap-2">
          {t('import.unsupported')}
          <Button type="button" variant="ghost" size="sm" onClick={onFocusText}>
            {t('import.useKeyboard')}
          </Button>
        </span>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {listening ? (
          <Button type="button" variant="danger" onClick={dictation.stop}>
            <Square aria-hidden="true" />
            {t('import.stop')}
          </Button>
        ) : (
          <Button type="button" onClick={dictation.start}>
            <Mic aria-hidden="true" />
            {t('import.start')}
          </Button>
        )}
        <span
          role="status"
          aria-live="polite"
          className="text-fg-muted inline-flex items-center gap-2 text-sm"
        >
          {listening && (
            <span aria-hidden="true" className="bg-danger size-2.5 animate-pulse rounded-full" />
          )}
          {listening ? t('import.listening') : t('import.notListening')}
        </span>
      </div>
      {offline && <Alert tone="warning">{t('import.offline')}</Alert>}
      {dictation.error && (
        <Alert tone={dictation.error === 'noSpeech' ? 'info' : 'error'}>
          {t(`import.errors.${dictation.error}`)}
        </Alert>
      )}
    </div>
  );
}

const TARGET_ORDER: ImportTarget[] = [
  'title',
  'description',
  'servings',
  'difficulty',
  'times',
  'ingredients',
  'steps',
  'notes',
  'storage',
  'source',
];

/** Shown after filling the form: what to check, what was kept, the original text and undo. */
export function ImportReview({
  draft,
  filled,
  kept,
  onUndo,
  onClose,
}: {
  draft: RecipeImportDraft;
  filled: ImportTarget[];
  kept: ImportTarget[];
  onUndo: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('recipes');
  const [showOriginal, setShowOriginal] = useState(false);
  const list = (targets: ImportTarget[]) =>
    TARGET_ORDER.filter((target) => targets.includes(target))
      .map((target) => t(`import.targets.${target}`))
      .join(', ');
  const notes = draft.review.map((item) => reviewText(item, t));
  return (
    <Card
      role="region"
      aria-labelledby="recipe-import-review"
      className="border-primary/40 bg-primary-soft/30 flex flex-col gap-3"
    >
      <div>
        <h2 id="recipe-import-review" className="font-sans text-base font-semibold">
          {draft.source.method === 'dictation'
            ? t('import.reviewTitleDictation')
            : t('import.reviewTitleText')}
        </h2>
        <p className="text-fg-muted text-sm">
          {filled.length ? t('import.filled', { fields: list(filled) }) : t('import.nothingFilled')}
        </p>
        {kept.length > 0 && (
          <p className="text-fg-muted text-sm">{t('import.kept', { fields: list(kept) })}</p>
        )}
      </div>
      {notes.length > 0 && (
        <div>
          <p className="text-sm font-semibold">{t('import.checkTitle')}</p>
          <ul className="text-fg-muted list-disc pl-5 text-sm">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-fg-muted text-sm">{t('import.reviewHint')}</p>
      {draft.source.originalText && (
        <Disclosure
          title={t('import.original')}
          open={showOriginal}
          onOpenChange={setShowOriginal}
          contentClassName="pt-1"
        >
          <p className="bg-surface max-h-64 overflow-y-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap">
            {draft.source.originalText}
          </p>
        </Disclosure>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('import.done')}
        </Button>
        <Button type="button" variant="ghost" onClick={onUndo}>
          <Undo2 aria-hidden="true" />
          {t('import.undo')}
        </Button>
      </div>
    </Card>
  );
}

type T = ReturnType<typeof useTranslation<'recipes'>>['t'];

function reviewText(item: ReviewItem, t: T): string {
  const number = (item.index ?? 0) + 1;
  switch (item.field) {
    case 'ingredients':
      if (item.reason === 'missing') return t('import.review.noIngredients');
      if (item.reason === 'merged') return t('import.review.ingredientMerged', { number });
      if (item.reason === 'unclear') return t('import.review.ingredientUnclear', { number });
      return t('import.review.ingredientApproximate', { number });
    case 'steps':
      if (item.reason === 'missing') return t('import.review.noSteps');
      if (item.reason === 'guessed') return t('import.review.stepsNarrated');
      if (item.reason === 'range') return t('import.review.stepRange', { number });
      return t('import.review.stepApproximate', { number });
    case 'title':
      return item.reason === 'missing'
        ? t('import.review.titleMissing')
        : t('import.review.titleGuessed');
    case 'servings':
      return t('import.review.servingsRange');
    default:
      return t('import.review.timeApproximate');
  }
}
