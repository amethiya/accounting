import type { AdminFirm, AdminUserState, FirmHealth } from '@books/shared';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { StatusChip } from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';
import { StateChip } from '../billing/index.js';

const HEALTH_TONE: Record<FirmHealth, StatusChipTone> = { active: 'success', quiet: 'warning', not_started: 'info', suspended: 'danger' };
const USER_TONE: Record<AdminUserState, StatusChipTone> = { active: 'success', invited: 'info', locked: 'warning', suspended: 'danger' };

export function HealthChip({ health }: { health: FirmHealth }) {
  const { t } = useAppTranslation('customers');
  return <StatusChip tone={HEALTH_TONE[health]}>{t(`health.${health}`)}</StatusChip>;
}

export function UserStateChip({ state }: { state: AdminUserState }) {
  const { t } = useAppTranslation('customers');
  return <StatusChip tone={USER_TONE[state]}>{t(`userState.${state}`)}</StatusChip>;
}

/** The plan's name with its state, or "No plan". */
export function PlanCell({ plan }: { plan: AdminFirm['plan'] }) {
  const { t } = useAppTranslation(['customers', 'plans']);
  if (!plan) return <span className="text-text-muted">{t('customers:noPlan')}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {plan.planName}
      <StateChip state={plan.state} />
    </span>
  );
}
