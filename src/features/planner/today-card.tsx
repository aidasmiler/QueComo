import { ArrowRight, CalendarDays, ShoppingCart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { isMealSlot, MEAL_SLOTS, startOfWeek, today } from '@/domain/planner/week';
import { useWeekPlan } from './hooks';

/** Home: what is on today's menu, one tap from the planner and the shopping list. */
export function TodayMenuCard() {
  const { t } = useTranslation(['planner', 'home']);
  const now = today();
  const plan = useWeekPlan(startOfWeek(now));
  const todays = (plan.data ?? []).filter((entry) => entry.plan_date === now);

  return (
    <Card className="flex flex-col gap-4 md:col-span-2">
      <div className="flex items-center gap-3">
        <span className="bg-primary-soft text-primary grid size-11 place-items-center rounded-full">
          <CalendarDays aria-hidden="true" className="size-5" />
        </span>
        <h2 className="text-2xl">{t('home:todayCard.title')}</h2>
      </div>
      {plan.isPending ? (
        <Skeleton className="h-16" />
      ) : todays.length === 0 ? (
        <p className="text-fg-muted">{t('home:todayCard.empty')}</p>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {MEAL_SLOTS.map((slot) => {
            const dishes = todays.filter((e) => isMealSlot(e.meal_slot) && e.meal_slot === slot);
            if (dishes.length === 0) return null;
            return (
              <div key={slot}>
                <dt className="text-fg-muted text-sm font-semibold">{t(`slots.${slot}`)}</dt>
                <dd>{dishes.map((d) => d.title).join(' · ')}</dd>
              </div>
            );
          })}
        </dl>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/planner">
            {t('home:todayCard.plan')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild variant="ghost">
          <Link to="/shopping">
            <ShoppingCart aria-hidden="true" />
            {t('home:todayCard.shopping')}
          </Link>
        </Button>
      </div>
    </Card>
  );
}
