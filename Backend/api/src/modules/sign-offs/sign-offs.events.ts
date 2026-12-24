import { eventChannel } from '../../common/domain-events.js';

/** What the alerts need to know. Ids only. */
export interface SignOffEvent {
  kind: 'asked' | 'approved' | 'changes_asked' | 'outdated';
  companyId: string;
  signOffId: string;
}
export const signOffEvents = eventChannel<SignOffEvent>('sign-offs');
