import { CircleAlert, CircleHelp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import type { DietVerdict } from '@/domain/classification';

/** Short note on a recipe card: only shown when it breaks or cannot confirm a restriction. */
export function DietBadge({ verdict }: { verdict: DietVerdict }) {
  const { t } = useTranslation(['recipes', 'profile']);
  if (!verdict.restriction) return null;
  const restriction = t(`profile:prefs.presets.${verdict.restriction}`);
  if (verdict.status === 'incompatible') {
    return (
      <span className="bg-warning-soft text-warning inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
        <CircleAlert aria-hidden="true" className="size-3.5" />
        {t('diet.notForYou', { restriction })}
      </span>
    );
  }
  if (verdict.status === 'unknown') {
    return (
      <span className="text-fg-muted inline-flex w-fit items-center gap-1 text-xs font-semibold">
        <CircleHelp aria-hidden="true" className="size-3.5" />
        {t('diet.unconfirmed', { restriction })}
      </span>
    );
  }
  return null;
}

/** Explanation on the recipe page, with the ingredient that breaks the restriction. */
export function DietNotice({ verdict }: { verdict: DietVerdict }) {
  const { t } = useTranslation(['recipes', 'profile']);
  if (!verdict.restriction) return null;
  const restriction = t(`profile:prefs.presets.${verdict.restriction}`);
  if (verdict.status === 'incompatible') {
    return (
      <Alert tone="warning">
        {t('diet.notForYouDetail', { restriction, term: verdict.term ?? '' })}
      </Alert>
    );
  }
  if (verdict.status === 'unknown') {
    return <Alert>{t('diet.unconfirmedDetail', { restriction })}</Alert>;
  }
  return null;
}
