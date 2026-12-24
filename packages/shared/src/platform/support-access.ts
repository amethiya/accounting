import { z } from 'zod';

import { listQuery, paginated } from '../pagination.js';

/**
 * M46, Q-ROLE-11 A: platform support may read a company's books only after the company says yes. One named person asks,
 * the company approves for a fixed window, and either side can end it early.
 */
export const SUPPORT_ACCESS_HOURS = 24;
/** A request nobody answered stops waiting after this many days. */
export const SUPPORT_REQUEST_DAYS = 7;

/** `active` and `expired` are derived from the clock, never stored. `unanswered`: nobody decided in time. */
export const supportAccessState = z.enum(['requested', 'active', 'declined', 'withdrawn', 'ended', 'expired', 'unanswered']);
export type SupportAccessState = z.infer<typeof supportAccessState>;

const person = z.object({ userId: z.string().uuid(), fullName: z.string() });

export const supportAccess = z.object({
  id: z.string().uuid(),
  company: z.object({ id: z.string().uuid(), name: z.string() }),
  requestedBy: person,
  reason: z.string(),
  state: supportAccessState,
  requestedAt: z.string(),
  decidedBy: person.nullable(),
  decidedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  endedBy: person.nullable(),
  endedAt: z.string().nullable(),
  /** This request was made by the caller. */
  isMine: z.boolean(),
});
export type SupportAccess = z.infer<typeof supportAccess>;

export const supportAccessQuery = listQuery.pick({ page: true, pageSize: true }).extend({
  /** `open`: waiting for an answer, or active now. */
  show: z.enum(['open', 'all']).default('all'),
});
export type SupportAccessQuery = z.infer<typeof supportAccessQuery>;

export const supportAccessList = paginated(supportAccess);
export type SupportAccessList = z.infer<typeof supportAccessList>;

/** What the company sees. `canDecide`: the caller may approve, decline and end. */
export const companySupportAccessList = supportAccessList.extend({ canDecide: z.boolean() });
export type CompanySupportAccessList = z.infer<typeof companySupportAccessList>;

export const requestSupportAccessBody = z.object({
  companyId: z.string().uuid(),
  /** Shown to the company, so it can decide. */
  reason: z.string().trim().min(1).max(500),
});
export type RequestSupportAccessBody = z.infer<typeof requestSupportAccessBody>;

export const supportAccessIdParams = z.object({ accessId: z.string().uuid() });
export const companySupportAccessParams = z.object({ id: z.string().uuid() });
export const companySupportAccessIdParams = z.object({ id: z.string().uuid(), accessId: z.string().uuid() });
