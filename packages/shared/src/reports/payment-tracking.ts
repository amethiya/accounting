import { z } from 'zod';

import { outstandingBillRow, outstandingSide } from './outstanding.js';
import { paginated } from '../pagination.js';
import { localeCode } from '../users/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1712 - payment tracking: reminders to customers by email (typed by the user, nothing sent automatically)
 * with a reminder log, and in-app follow-ups with a due count. Money is a NUMERIC decimal string.
 */

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const money = z.string();
const timestamp = z.string();

export const REMINDER_MAX_RECIPIENTS = 5;
export const REMINDER_SUBJECT_MAX = 150;
export const REMINDER_BODY_MAX = 5000;
/** D6: reminders one company may queue per rolling hour. */
export const REMINDER_HOURLY_LIMIT = 20;
export const FOLLOW_UP_NOTE_MAX = 500;
export const FOLLOW_UP_MAX_PAGE_SIZE = 200;

const userRef = z.object({ userId: uuid, fullName: z.string() });
export type PaymentUserRef = z.infer<typeof userRef>;

export const reminderStatus = z.enum(['queued', 'sent', 'failed']);
export type ReminderStatus = z.infer<typeof reminderStatus>;

// ---------------------------------------------------------------- reminders

export const reminderPreviewBody = z.object({ partyId: uuid }).strict();
export type ReminderPreviewBody = z.infer<typeof reminderPreviewBody>;

export const reminderPreviewResponse = z.object({
  partyId: uuid,
  partyName: z.string(),
  /** The party's Masters email (0 or 1 address); the user may replace it with up to 5 (D3). */
  to: z.array(z.string()),
  openItems: z.array(outstandingBillRow),
  totalDue: money,
  lastSentAt: timestamp.nullable(),
  /** Q-RPT-02 A: the text the form starts with (the company's own template, else the built-in default), placeholders filled. The user edits it; what they send is what they typed. */
  suggested: z.object({ locale: localeCode, subject: z.string(), body: z.string() }),
});
export type ReminderPreviewResponse = z.infer<typeof reminderPreviewResponse>;

const recipient = z.string().trim().toLowerCase().email(VALIDATION_CODES.EMAIL_INVALID).max(254);

export const sendReminderBody = z
  .object({
    partyId: uuid,
    to: z
      .array(recipient)
      .min(1)
      .max(REMINDER_MAX_RECIPIENTS)
      .transform((list) => [...new Set(list)])
      .optional(),
    subject: z.string().trim().min(1).max(REMINDER_SUBJECT_MAX),
    body: z.string().trim().min(1).max(REMINDER_BODY_MAX),
    includeOpenItems: z.boolean().default(true),
    force: z.boolean().default(false),
  })
  .strict();
export type SendReminderBody = z.infer<typeof sendReminderBody>;

export const reminderView = z.object({
  id: uuid,
  partyId: uuid,
  partyName: z.string(),
  to: z.array(z.string()),
  subject: z.string(),
  includeOpenItems: z.boolean(),
  totalDue: money,
  status: reminderStatus,
  failureCode: z.string().nullable(),
  createdBy: userRef,
  createdAt: timestamp,
  sentAt: timestamp.nullable(),
});
export type ReminderView = z.infer<typeof reminderView>;

export const reminderSnapshot = z.object({ items: z.array(outstandingBillRow), total: money, asOf: isoDate });
export type ReminderSnapshot = z.infer<typeof reminderSnapshot>;

export const reminderDetail = reminderView.extend({
  body: z.string(),
  openItemsSnapshot: reminderSnapshot.nullable(),
});
export type ReminderDetail = z.infer<typeof reminderDetail>;

export const reminderIdParams = z.object({ id: uuid });

export const reminderListQuery = z.object({
  partyId: uuid.optional(),
  status: reminderStatus.optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(FOLLOW_UP_MAX_PAGE_SIZE).default(50),
});
export type ReminderListQuery = z.infer<typeof reminderListQuery>;
export const reminderListResponse = paginated(reminderView);

// ---------------------------------------------------------------- template (Q-RPT-02 A)

/** The only placeholders a template may use (`{{name}}`); anything else is refused on save. */
export const REMINDER_PLACEHOLDERS = ['companyName', 'partyName', 'amountDue', 'invoiceCount'] as const;

export const reminderTemplateQuery = z.object({ locale: localeCode.optional() });
export type ReminderTemplateQuery = z.infer<typeof reminderTemplateQuery>;

export const reminderTemplateBody = z
  .object({
    locale: localeCode,
    subject: z.string().trim().min(1).max(REMINDER_SUBJECT_MAX),
    body: z.string().trim().min(1).max(REMINDER_BODY_MAX),
  })
  .strict();
export type ReminderTemplateBody = z.infer<typeof reminderTemplateBody>;

export const reminderTemplateView = z.object({
  locale: localeCode,
  subject: z.string(),
  body: z.string(),
  /** True while the company has saved nothing for this language (the built-in default is shown). */
  isDefault: z.boolean(),
  placeholders: z.array(z.string()),
  updatedAt: timestamp.nullable(),
});
export type ReminderTemplateView = z.infer<typeof reminderTemplateView>;

// ---------------------------------------------------------------- follow-ups

export const followUpStatus = z.enum(['open', 'done', 'cancelled']);
export type FollowUpStatus = z.infer<typeof followUpStatus>;

export const followUpBody = z
  .object({
    partyId: uuid,
    dueOn: isoDate,
    note: z.string().trim().min(1).max(FOLLOW_UP_NOTE_MAX),
    assignedTo: uuid,
  })
  .strict();
export type FollowUpBody = z.infer<typeof followUpBody>;

export const followUpUpdateBody = z
  .object({
    dueOn: isoDate.optional(),
    note: z.string().trim().min(1).max(FOLLOW_UP_NOTE_MAX).optional(),
    assignedTo: uuid.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .refine((b) => b.dueOn !== undefined || b.note !== undefined || b.assignedTo !== undefined, { message: VALIDATION_CODES.EMPTY_PATCH });
export type FollowUpUpdateBody = z.infer<typeof followUpUpdateBody>;

export const followUpCloseBody = z
  .object({ outcome: z.enum(['done', 'cancelled']), expectedVersion: z.number().int().min(1) })
  .strict();
export type FollowUpCloseBody = z.infer<typeof followUpCloseBody>;

export const followUpIdParams = z.object({ id: uuid });

export const followUpView = z.object({
  id: uuid,
  partyId: uuid,
  partyName: z.string(),
  side: outstandingSide,
  dueOn: isoDate,
  note: z.string(),
  assignedTo: userRef,
  status: followUpStatus,
  closedAt: timestamp.nullable(),
  closedBy: userRef.nullable(),
  version: z.number().int(),
  createdBy: userRef,
  createdAt: timestamp,
  updatedAt: timestamp,
  /** Open and due before today (Asia/Kolkata). */
  overdue: z.boolean(),
});
export type FollowUpView = z.infer<typeof followUpView>;

export const followUpListQuery = z.object({
  side: outstandingSide.optional(),
  status: followUpStatus.default('open'),
  assignedTo: z.union([z.literal('me'), uuid]).optional(),
  dueBy: isoDate.optional(),
  partyId: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(FOLLOW_UP_MAX_PAGE_SIZE).default(50),
});
export type FollowUpListQuery = z.infer<typeof followUpListQuery>;
export const followUpListResponse = paginated(followUpView);

export const followUpSummary = z.object({
  dueToday: z.number().int(),
  overdue: z.number().int(),
  assignedToMeDue: z.number().int(),
});
export type FollowUpSummary = z.infer<typeof followUpSummary>;
