import type { SubscriptionDetail } from '@books/shared';

export type SimpleAction = 'activate' | 'cancel' | 'resume' | 'end';

/** What the server allows in each state, so no button leads to a refusal. */
export function actionsFor(s: Pick<SubscriptionDetail, 'state' | 'currentPeriodEnd'>): { simple: SimpleAction[]; changePlan: boolean; extend: boolean } {
  const trial = s.state === 'trialing' || s.state === 'trial_ended';
  const running = trial || s.state === 'active' || s.state === 'past_due';
  const simple: SimpleAction[] = [];
  if (trial || s.state === 'ended') simple.push('activate');
  if (running) simple.push('cancel');
  if (s.state === 'cancelled') simple.push('resume');
  simple.push('end');
  return { simple, changePlan: running, extend: trial };
}
