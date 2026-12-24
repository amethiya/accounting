import { z } from 'zod';

import { GST_RETURN_TYPES } from '../gst/returns/period.js';
import { paginated } from '../pagination.js';

/**
 * Sign-off: the accountant sends the final figures, the customer reads and approves them, and the app keeps the name, the
 * date and the figures. If the books change afterwards, the approval no longer counts.
 */
export const SIGN_OFF_KINDS = ['year_accounts', ...GST_RETURN_TYPES] as const;
export const signOffKind = z.enum(SIGN_OFF_KINDS);
export type SignOffKind = z.infer<typeof signOffKind>;

/** waiting: the customer must read it. changes_asked: the customer said something is wrong. outdated: the figures changed. */
export const SIGN_OFF_STATUSES = ['waiting', 'approved', 'changes_asked', 'cancelled', 'outdated'] as const;
export const signOffStatus = z.enum(SIGN_OFF_STATUSES);
export type SignOffStatus = z.infer<typeof signOffStatus>;

export const SIGN_OFF_TEXT_MAX = 1000;
const id = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().trim().min(3).max(SIGN_OFF_TEXT_MAX);

/** One line. `key` is translated by the screen; `name` is a group or account of the books. Money is a decimal string. */
export const signOffRow = z.object({ key: z.string().optional(), name: z.string().optional(), amount: z.string(), level: z.number().int().min(0).max(6).optional(), total: z.boolean().optional() });
export type SignOffRow = z.infer<typeof signOffRow>;
export const signOffFigures = z.object({
  /** The few figures to read first. */
  highlights: z.array(signOffRow),
  sections: z.array(z.object({ key: z.string(), rows: z.array(signOffRow) })),
});
export type SignOffFigures = z.infer<typeof signOffFigures>;

export const signOffView = z.object({
  id,
  company: z.object({ id, name: z.string() }),
  kind: signOffKind,
  period: z.string(),
  dateFrom: z.string(),
  dateTo: z.string(),
  status: signOffStatus,
  /** True when the customer had approved and the figures changed after that. */
  approvalVoid: z.boolean(),
  message: z.string().nullable(),
  dueOn: z.string().nullable(),
  firmName: z.string(),
  requestedByName: z.string(),
  requestedAt: z.string(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
  endedAt: z.string().nullable(),
});
export type SignOffView = z.infer<typeof signOffView>;
export const signOffDetailView = signOffView.extend({ figures: signOffFigures, can: z.object({ decide: z.boolean(), cancel: z.boolean(), askAgain: z.boolean() }) });
export type SignOffDetailView = z.infer<typeof signOffDetailView>;

const page = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) };
export const signOffListQuery = z.object({ status: signOffStatus.optional(), kind: signOffKind.optional(), ...page });
export type SignOffListQuery = z.infer<typeof signOffListQuery>;
export const practiceSignOffListQuery = signOffListQuery.extend({ search: z.string().trim().min(1).max(100).optional(), companyId: id.optional() });
export type PracticeSignOffListQuery = z.infer<typeof practiceSignOffListQuery>;
export const signOffCounts = z.object({ waiting: z.number().int(), approved: z.number().int(), changes_asked: z.number().int(), cancelled: z.number().int(), outdated: z.number().int() });
export type SignOffCounts = z.infer<typeof signOffCounts>;
export const signOffListResponse = paginated(signOffView).extend({ counts: signOffCounts, can: z.object({ ask: z.boolean() }) });
export type SignOffListResponse = z.infer<typeof signOffListResponse>;

export const signOffSubject = z.object({ kind: signOffKind, period: z.string().trim().min(7).max(10) });
/** What can be sent for approval now, for the accountant's form. */
export const signOffChoices = z.object({
  years: z.array(z.object({ period: z.string(), label: z.string() })),
  /** Newest first. Empty when the company has no GST number. */
  gstPeriods: z.array(z.string()),
});
export type SignOffChoices = z.infer<typeof signOffChoices>;
export const signOffPreview = z.object({ figures: signOffFigures, dateFrom: z.string(), dateTo: z.string() });
export type SignOffPreview = z.infer<typeof signOffPreview>;

export const askSignOffBody = signOffSubject.extend({ message: z.string().trim().max(SIGN_OFF_TEXT_MAX).optional(), dueOn: isoDate.optional() }).strict();
export type AskSignOffBody = z.infer<typeof askSignOffBody>;
/** `checked` is the tick next to "I have read these figures". */
export const approveSignOffBody = z.object({ checked: z.literal(true) }).strict();
export type ApproveSignOffBody = z.infer<typeof approveSignOffBody>;
export const askSignOffChangesBody = z.object({ note: text }).strict();
export type AskSignOffChangesBody = z.infer<typeof askSignOffChangesBody>;
export const signOffIdParams = z.object({ id });
