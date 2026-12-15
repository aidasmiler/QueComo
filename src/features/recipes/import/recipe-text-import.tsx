import { ClipboardPaste, FileText, Link2, Mic, PenLine, Square, Undo2, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import type { ImportMethod, RecipeImportDraft } from '@/domain/recipes/import/draft';
import {
  MAX_IMPORT_TEXT,
  rulesTextParser,
  type RecipeTextParser,
} from '@/domain/recipes/import/text-parser';
import { normaliseSourceUrl } from '@/domain/recipes/source-url';
import type { ImportTarget } from './apply-draft';
import { findUrl, linkHost } from './import-drafts';
import { reviewText } from './review-text';
import { useDictation } from './use-dictation';

/**
 * §107 inside a saved draft whose link could not be read: paste the recipe's text or dictate
 * it, and it fills what is still missing (nothing the person corrected is changed).
 */
export function TextImportEntry({
  onDraft,
  parser = rulesTextParser,
  title,
  body,
}: {
  onDraft: (draft: RecipeImportDraft) => void;
  parser?: RecipeTextParser;
  title: string;
  body: string;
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
            {title}
          </h2>
          <p className="text-fg-muted text-sm">{body}</p>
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

/**
 * The «Nueva receta» screen (redesign A): one box for a pasted recipe, a link or a dictation,
 * and one button. A link is saved and read from the web; text is ordered by the parser. Writing
 * it by hand is the quiet alternative.
 */
export function RecipeEntryBox({
  onDraft,
  onSaveLink,
  onManual,
  onCancel,
  busy = false,
  parser = rulesTextParser,
}: {
  onDraft: (draft: RecipeImportDraft) => void;
  onSaveLink: (url: string, caption: RecipeImportDraft | null, importNow: boolean) => void;
  onManual: () => void;
  onCancel: () => void;
  busy?: boolean;
  parser?: RecipeTextParser;
}) {
  const { t, i18n } = useTranslation(['recipes', 'common']);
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
  const linkFound = method === 'text' ? findUrl(text) : null;
  const link = linkFound ? normaliseSourceUrl(linkFound) : null;

  const dictate = () => {
    setMethod('dictation');
    // Started from the tap itself: browsers only ask for the microphone after a user gesture.
    if (dictation.supported) dictation.start();
  };

  const submit = () => {
    dictation.stop();
    if (link && linkFound) {
      // A post's caption pasted with the link fills the draft; a short note shared with it
      // ("Mira esta receta") has no ingredients or steps and is left out, not taken as a title.
      const extra = text.replace(linkFound, ' ').trim();
      const parsed = extra ? parser.parse(extra, 'url') : null;
      const caption = parsed && (parsed.ingredients.length || parsed.steps.length) ? parsed : null;
      if (caption) caption.source.url = link;
      onSaveLink(link, caption, true);
      return;
    }
    onDraft(parser.parse(text, method));
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted">{t('entry.lead')}</p>
      <Card className="flex flex-col gap-3">
        {method === 'dictation' && (
          <DictationControls dictation={dictation} onFocusText={() => textArea.current?.focus()} />
        )}
        <Textarea
          ref={textArea}
          aria-label={t('import.textLabel')}
          aria-describedby={hintId}
          placeholder={
            method === 'dictation' ? t('import.dictatePlaceholder') : t('entry.placeholder')
          }
          rows={8}
          maxLength={MAX_IMPORT_TEXT}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {listening && dictation.interim && (
          <p className="text-fg-muted text-sm italic">{dictation.interim}</p>
        )}
        {link ? (
          <p
            id={hintId}
            role="status"
            className="bg-primary-soft text-fg flex items-start gap-2 rounded-md px-3 py-2 text-sm"
          >
            <Link2 aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
            {t('entry.linkDetected', { host: linkHost(link) })}
          </p>
        ) : (
          <p id={hintId} className="text-fg-muted text-sm">
            {method === 'dictation' ? t('import.dictateHint') : t('entry.hint')}
          </p>
        )}
        {method === 'dictation' && <p className="text-fg-muted text-xs">{t('import.privacy')}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {method === 'text' && (
            <Button type="button" variant="secondary" onClick={dictate}>
              <Mic aria-hidden="true" />
              {t('import.dictate')}
            </Button>
          )}
          <Button
            type="button"
            className="ml-auto"
            disabled={text.trim() === '' || busy}
            loading={busy}
            onClick={submit}
          >
            {t('entry.continue')}
          </Button>
        </div>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onManual}>
          <PenLine aria-hidden="true" />
          {t('entry.manual')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('common:actions.cancel')}
        </Button>
      </div>
    </div>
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

/**
 * Shown after filling the form: one line, what to check, the original text and undo. It is a
 * notice, not a step: the person can close it or simply carry on with the form.
 */
export function ImportReview({
  draft,
  kept,
  onUndo,
  onClose,
}: {
  draft: RecipeImportDraft;
  kept: ImportTarget[];
  onUndo?: () => void;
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
      className="border-primary/40 bg-primary-soft/30 flex flex-col gap-2 py-3"
    >
      <div className="flex items-start gap-2">
        <h2
          id="recipe-import-review"
          className="min-w-0 flex-1 pt-2 font-sans text-base font-semibold"
        >
          {draft.source.method === 'dictation'
            ? t('import.reviewTitleDictation')
            : draft.source.method === 'url'
              ? t('drafts.reviewTitleLink')
              : t('import.reviewTitleText')}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('import.closeNotice')}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {kept.length > 0 && (
        <p className="text-fg-muted text-sm">{t('import.kept', { fields: list(kept) })}</p>
      )}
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
      <div className="flex flex-wrap items-center gap-2">
        {draft.source.originalText && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={showOriginal}
            onClick={() => setShowOriginal((v) => !v)}
          >
            {t('import.original')}
          </Button>
        )}
        {onUndo && (
          <Button type="button" variant="ghost" size="sm" onClick={onUndo}>
            <Undo2 aria-hidden="true" />
            {t('import.undo')}
          </Button>
        )}
      </div>
      {showOriginal && draft.source.originalText && (
        <p className="bg-surface max-h-64 overflow-y-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap">
          {draft.source.originalText}
        </p>
      )}
    </Card>
  );
}
