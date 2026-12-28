import type { AdminUserState, FirmHealth, SubscriptionState } from '@books/shared';

import type { Tone } from '../../shared/ui';

export const healthTone: Record<FirmHealth, Tone> = { active: 'success', quiet: 'warning', not_started: 'info', suspended: 'danger' };
export const userTone: Record<AdminUserState, Tone> = { active: 'success', invited: 'info', locked: 'warning', suspended: 'danger' };
export const planTone: Record<SubscriptionState, Tone> = {
  trialing: 'info',
  trial_ended: 'warning',
  active: 'success',
  past_due: 'warning',
  suspended: 'danger',
  cancelled: 'neutral',
  ended: 'neutral',
};
