import type { useTranslation } from 'react-i18next';
import type { ReviewItem } from '@/domain/recipes/import/draft';

export type T = ReturnType<typeof useTranslation<'recipes'>>['t'];

export function reviewText(item: ReviewItem, t: T): string {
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
