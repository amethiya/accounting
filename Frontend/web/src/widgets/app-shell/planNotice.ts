import { planFeatureForPath } from '@books/shared';
import type { EntitlementsView } from '@books/shared';

import { todayIso } from '../../shared/lib/dates.js';

const TRIAL_NOTICE_DAYS = 7;
const DAY_MS = 86_400_000;

type Notice = { tone: 'danger' | 'warning' | 'info'; key: 'readOnly' | 'notIncluded' | 'trialEnds' | 'paymentLate' | 'nearLimit' | 'atLimit'; date?: string };

/** The one plan message a page shows, the most serious first. `manages` = this person can do something about the plan. */
export function planNotice(view: EntitlementsView | undefined, path: string, manages: boolean, now = Date.now()): Notice | null {
  if (!view?.hasPlan) return null;
  if (view.readOnly) return { tone: 'danger', key: 'readOnly' };
  const feature = planFeatureForPath(path);
  if (feature && view.lockedFeatures.includes(feature)) return { tone: 'info', key: 'notIncluded' };
  if (!manages) return null;
  if (view.state === 'past_due' && view.readOnlyFrom && view.readOnlyFrom > todayIso()) return { tone: 'warning', key: 'paymentLate', date: view.readOnlyFrom };
  if (view.usage.some((m) => m.level === 'reached')) return { tone: 'warning', key: 'atLimit' };
  if (view.trialEndsAt && Date.parse(view.trialEndsAt) - now <= TRIAL_NOTICE_DAYS * DAY_MS) return { tone: 'info', key: 'trialEnds', date: view.trialEndsAt };
  if (view.usage.some((m) => m.level === 'warning')) return { tone: 'info', key: 'nearLimit' };
  return null;
}
