import { ChevronRight, FileText, Inbox, Link2, Mic } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Disclosure } from '@/components/ui/disclosure';
import { errorMessage } from '@/lib/supabase/errors';
import { useImportDrafts } from '../hooks';
import { DraftStatusBadge } from './import-draft-panel';
import { linkHost, type ImportDraftStatus } from './import-drafts';

const METHOD_ICON = { text: FileText, dictation: Mic, url: Link2 } as const;

/**
 * "Por revisar" on the recipe list: saved import drafts of the household, newest first. They are
 * not recipes, so they never mix with the list, the planner or the shopping list.
 */
export function ImportDraftsSection() {
  const { t, i18n } = useTranslation('recipes');
  const drafts = useImportDrafts();
  const [open, setOpen] = useState(true);
  if (drafts.isError) {
    return (
      <Alert tone="error" className="mb-4">
        {t('drafts.listError', { error: errorMessage(drafts.error) })}
      </Alert>
    );
  }
  const rows = drafts.data ?? [];
  if (!rows.length) return null;
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  return (
    <section
      aria-labelledby="import-drafts-heading"
      className="border-primary/30 bg-primary-soft/30 mb-6 rounded-lg border px-4 py-2"
    >
      <Disclosure
        title={
          <span id="import-drafts-heading" className="inline-flex items-center gap-2">
            <Inbox aria-hidden="true" className="text-primary size-5" />
            {t('drafts.listTitle', { count: rows.length })}
          </span>
        }
        open={open}
        onOpenChange={setOpen}
        headingLevel={2}
      >
        <p className="text-fg-muted pb-2 text-sm">{t('drafts.listHint')}</p>
        <ul className="divide-border/70 flex flex-col divide-y">
          {rows.map((row) => {
            const Icon = METHOD_ICON[row.method as keyof typeof METHOD_ICON] ?? FileText;
            const name =
              row.title?.trim() ||
              (row.source_url ? linkHost(row.source_url) : t('drafts.untitled'));
            return (
              <li key={row.id}>
                <Link
                  to={`/recipes/drafts/${row.id}`}
                  className="hover:bg-surface/70 -mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-2"
                >
                  <Icon aria-hidden="true" className="text-fg-muted size-5 shrink-0" />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate font-semibold">{name}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      <DraftStatusBadge status={row.status as ImportDraftStatus} />
                      <span className="text-fg-muted text-xs">
                        {t('drafts.updated', { date: date.format(new Date(row.updated_at)) })}
                      </span>
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="text-fg-muted size-5 shrink-0" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Disclosure>
    </section>
  );
}
