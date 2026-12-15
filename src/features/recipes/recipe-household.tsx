import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  HouseholdScope,
  useActiveHousehold,
  useSelectedHousehold,
} from '@/features/households/active-household';

/**
 * A recipe always works with its own household: catalog, kitchen and menu are those of the
 * household it belongs to, even when another one is chosen in the switcher.
 */
export function RecipeHouseholdScope({
  householdId,
  leaveOnSwitch = false,
  children,
}: {
  householdId: string;
  /** Go back to the list when the person switches household while this screen is open. */
  leaveOnSwitch?: boolean;
  children: ReactNode;
}) {
  return (
    <HouseholdScope householdId={householdId}>
      {leaveOnSwitch && <LeaveOnSwitch householdId={householdId} />}
      {children}
    </HouseholdScope>
  );
}

function LeaveOnSwitch({ householdId }: { householdId: string }) {
  const selected = useSelectedHousehold();
  const navigate = useNavigate();
  const previous = useRef(selected?.id);
  useEffect(() => {
    const changed = previous.current !== selected?.id;
    previous.current = selected?.id;
    if (changed && selected && selected.id !== householdId) {
      void navigate('/recipes', { replace: true });
    }
  }, [selected, householdId, navigate]);
  return null;
}

/** "Esta receta es de «Familia». Cambiar a Familia", shown when it isn't the chosen household. */
export function RecipeHouseholdNotice({ householdId }: { householdId: string }) {
  const { t } = useTranslation('recipes');
  const selected = useSelectedHousehold();
  const { households, setActiveId } = useActiveHousehold();
  const owner = households.find((h) => h.id === householdId);
  if (!selected || !owner || selected.id === householdId) return null;
  return (
    <Alert tone="warning">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{t('household.otherNotice', { name: owner.name, active: selected.name })}</p>
        <Button variant="outline" onClick={() => setActiveId(householdId)}>
          {t('household.switchTo', { name: owner.name })}
        </Button>
      </div>
    </Alert>
  );
}
