import {
  CircleAlert,
  CircleCheck,
  Clock3,
  DownloadCloud,
  ExternalLink,
  Inbox,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Disclosure } from '@/components/ui/disclosure';
import { useToast } from '@/components/ui/toast';
import type { ImportMethod } from '@/domain/recipes/import/draft';
import { errorMessage } from '@/lib/supabase/errors';
import { cn } from '@/lib/utils/cn';
import type { ImportDraftRow } from '../api';
import { useDeleteImportDraft } from '../hooks';
import type { RecipeFormValues } from '../recipe-form-schema';
import {
  draftStatus,
  missingParts,
  linkHost,
  type ImportDraftError,
  type ImportDraftStatus,
} from './import-drafts';
import type { useDraftAutosave } from './use-draft-autosave';

const STATUS_ICON = { pending: Clock3, ready: CircleCheck, attention: CircleAlert } as const;

export function DraftStatusBadge({
  status,
  className,
}: {
  status: ImportDraftStatus;
  className?: string;
}) {
  const { t } = useTranslation('recipes');
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        status === 'ready' && 'bg-primary-soft text-primary',
        status === 'pending' && 'bg-surface-muted text-fg-muted',
        status === 'attention' && 'bg-warning-soft text-warning',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {t(`drafts.status.${status}`)}
    </span>
  );
}

/**
 * Top of a saved draft: its live status, where it came from, whether the last change is saved,
 * the original text and "Descartar borrador".
 */
export function ImportDraftPanel({
  row,
  control,
  method,
  error,
  originalText,
  autosave,
  importing = false,
  attempts = 0,
  onImport,
  manualOnly = false,
  onDiscarded,
}: {
  /** Links QuéComo cannot read (Instagram): explain how to complete them. */
  manualOnly?: boolean;
  importing?: boolean;
  attempts?: number;
  /** Reads the saved link again (web pages with Schema.org/Recipe). */
  onImport?: () => void;
  row: ImportDraftRow;
  control: Control<RecipeFormValues>;
  method: ImportMethod;
  error: ImportDraftError | null;
  /** Shown here only when the import review card (which also shows it) is closed. */
  originalText: string | null;
  autosave: ReturnType<typeof useDraftAutosave>;
  onDiscarded: () => void;
}) {
  const { t } = useTranslation('recipes');
  const toast = useToast();
  const values = useWatch({ control }) as RecipeFormValues;
  const status = draftStatus(method, values, error);
  const missing = status === 'attention' ? missingParts(values) : [];
  const remove = useDeleteImportDraft();
  const [confirm, setConfirm] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const url = row.source_url;

  return (
    <Card
      role="region"
      aria-labelledby="import-draft-title"
      className="border-primary/40 bg-primary-soft/30 flex flex-col gap-3"
    >
      <div className="flex items-start gap-3">
        <Inbox aria-hidden="true" className="text-primary mt-0.5 size-5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="import-draft-title" className="font-sans text-base font-semibold">
              {t('drafts.panelTitle')}
            </h2>
            <DraftStatusBadge status={status} />
          </div>
          <p className="text-fg-muted text-sm">{t(`drafts.statusHelp.${status}`)}</p>
          {missing.length > 0 && (
            <p className="text-fg-muted text-sm">
              {t('drafts.missing', {
                parts: missing.map((part) => t(`drafts.parts.${part}`)).join(', '),
              })}
            </p>
          )}
          <p className="text-fg-muted text-xs" role="status" aria-live="polite">
            {t(`drafts.autosave.${autosave.state}`)}
          </p>
        </div>
      </div>

      {autosave.state === 'error' && (
        <Alert tone="warning">
          <span className="flex flex-col items-start gap-2">
            {t('drafts.autosaveFailed')}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void autosave.retry()}
            >
              {t('drafts.retrySave')}
            </Button>
          </span>
        </Alert>
      )}
      {importing && (
        <p className="text-fg-muted text-sm" role="status">
          {t('drafts.importing')}
        </p>
      )}
      {manualOnly && <Alert tone="info">{t('drafts.instagram')}</Alert>}
      {error && !importing && <Alert tone="warning">{t(`drafts.errors.${error}`)}</Alert>}

      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold break-all underline-offset-4 hover:underline"
        >
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          {t('drafts.openLink', { host: linkHost(url) })}
        </a>
      )}

      {originalText && (
        <Disclosure
          title={t('import.original')}
          open={showOriginal}
          onOpenChange={setShowOriginal}
          contentClassName="pt-1"
        >
          <p className="bg-surface max-h-64 overflow-y-auto rounded-md p-3 text-sm break-words whitespace-pre-wrap">
            {originalText}
          </p>
        </Disclosure>
      )}

      <div className="flex flex-wrap gap-2">
        {onImport && (
          <Button type="button" variant="secondary" loading={importing} onClick={onImport}>
            {attempts === 0 ? (
              <DownloadCloud aria-hidden="true" />
            ) : (
              <RotateCw aria-hidden="true" />
            )}
            {attempts === 0 ? t('drafts.import') : t('drafts.retry')}
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden="true" />
          {t('drafts.discard')}
        </Button>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('drafts.discardTitle')}
        description={t('drafts.discardBody')}
        confirmLabel={t('drafts.discardConfirm')}
        onConfirm={async () => {
          autosave.stop();
          try {
            await remove.mutateAsync(row.id);
            onDiscarded();
          } catch (e) {
            autosave.resume();
            toast.show(errorMessage(e), 'error');
          }
        }}
      />
    </Card>
  );
}
