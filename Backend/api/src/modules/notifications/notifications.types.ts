import type { NotificationKind, NotificationLink, NotificationParams } from '@books/shared';

import type { ClientRequestDomainEvent } from '../client-requests/client-requests.types.js';
import type { PortalEvent } from '../customer-portal/customer-portal.events.js';
import type { ReviewDomainEvent } from '../review/review.types.js';
import type { SignOffEvent } from '../sign-offs/sign-offs.events.js';

/** One alert for one user, before their choices are applied. Exactly one of the two scope ids may be null, never both. */
export interface AlertDraft {
  userId: string;
  companyId: string | null;
  caFirmId: string | null;
  kind: NotificationKind;
  entityId: string | null;
  params: NotificationParams;
  link: NotificationLink;
  /** Same user + same key = the same alert: a retried job or a second scan never repeats it. */
  dedupeKey: string;
  /** Skip when the user already got this kind for this entity in the last few minutes (a reply and its files are one thing). */
  collapse?: boolean;
}

/** What travels through Redis: ids and codes only. */
export type AlertJobData =
  | { kind: 'review'; event: ReviewDomainEvent }
  | { kind: 'request'; event: ClientRequestDomainEvent; at: string }
  | { kind: 'papers'; event: PortalEvent; at: string }
  | { kind: 'sign_off'; event: SignOffEvent }
  | { kind: 'due_scan' };

export interface AlertRow {
  id: string;
  userId: string;
  companyId: string | null;
  caFirmId: string | null;
  kind: NotificationKind;
  params: NotificationParams;
  link: NotificationLink;
  createdAt: string;
  readAt: string | null;
}
