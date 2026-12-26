import { z } from 'zod';

import { monthPaperKind } from '../customer-portal/months.js';
import { paginated } from '../pagination.js';

/**
 * M16 - alerts (T-2601). An alert belongs to one user. `kind` says what happened, `topic` groups kinds for the user's
 * on/off choices, `link` says where it opens (the portal turns it into a route) and `params` carries the few values the
 * translated sentence needs. No amounts, message bodies or rejection reasons are ever stored on an alert.
 */

export const NOTIFICATION_TOPICS = [
  'review_waiting',
  'review_returned',
  'review_approved',
  'review_comment',
  'request_new',
  'request_reply',
  'papers_new',
  'papers_resend',
  'sign_off',
  'due',
] as const;
export const notificationTopic = z.enum(NOTIFICATION_TOPICS);
export type NotificationTopic = z.infer<typeof notificationTopic>;

/** Which topic each kind belongs to. The single list of kinds: a new alert is one row here plus its text. */
export const NOTIFICATION_KIND_TOPIC = {
  review_submitted: 'review_waiting',
  review_returned: 'review_returned',
  review_approved: 'review_approved',
  review_edited: 'review_approved',
  review_commented: 'review_comment',
  request_raised: 'request_new',
  request_reopened: 'request_new',
  request_replied: 'request_reply',
  request_resolved: 'request_reply',
  request_cancelled: 'request_reply',
  papers_sent: 'papers_new',
  papers_resend: 'papers_resend',
  months_complete: 'papers_new',
  months_again: 'papers_resend',
  sign_off_asked: 'sign_off',
  sign_off_due: 'sign_off',
  sign_off_approved: 'sign_off',
  sign_off_changes: 'sign_off',
  sign_off_outdated: 'sign_off',
  request_due: 'due',
  follow_up_due: 'due',
  bills_to_pay: 'due',
  payments_overdue: 'due',
  gst_due: 'due',
  gst_overdue: 'due',
  practice_gst_due: 'due',
  practice_gst_overdue: 'due',
  small_supplier_due: 'due',
  small_supplier_late: 'due',
  notice_due: 'due',
  notice_late: 'due',
  cash_low: 'due',
  cheques_to_deposit: 'due',
  cheques_to_clear: 'due',
  memo_due: 'due',
  months_due: 'due',
  months_late: 'due',
  practice_months_late: 'due',
} as const satisfies Record<string, NotificationTopic>;
export type NotificationKind = keyof typeof NOTIFICATION_KIND_TOPIC;
export const NOTIFICATION_KINDS = Object.keys(NOTIFICATION_KIND_TOPIC) as [NotificationKind, ...NotificationKind[]];
export const notificationKind = z.enum(NOTIFICATION_KINDS);

export interface NotificationChannels {
  inApp: boolean;
  email: boolean;
}

/** Used until the user chooses otherwise: email only for what needs the person to act. */
export const NOTIFICATION_DEFAULTS: Record<NotificationTopic, NotificationChannels> = {
  review_waiting: { inApp: true, email: false },
  review_returned: { inApp: true, email: true },
  review_approved: { inApp: true, email: false },
  review_comment: { inApp: true, email: false },
  request_new: { inApp: true, email: true },
  request_reply: { inApp: true, email: false },
  papers_new: { inApp: true, email: false },
  papers_resend: { inApp: true, email: true },
  sign_off: { inApp: true, email: true },
  due: { inApp: true, email: true },
};

const id = z.string().uuid();

export const notificationLink = z.discriminatedUnion('to', [
  z.object({ to: z.literal('approval'), companyId: id, itemId: id }),
  z.object({ to: z.literal('practiceReview'), firmId: id, companyId: id, itemId: id }),
  z.object({ to: z.literal('document'), companyId: id, documentType: z.string(), documentId: id }),
  z.object({ to: z.literal('request'), companyId: id, requestId: id }),
  z.object({ to: z.literal('practiceRequest'), firmId: id, companyId: id, requestId: id }),
  z.object({ to: z.literal('followUps'), companyId: id }),
  z.object({ to: z.literal('payables'), companyId: id }),
  z.object({ to: z.literal('receivables'), companyId: id }),
  z.object({ to: z.literal('gst'), companyId: id }),
  z.object({ to: z.literal('practiceClients'), firmId: id }),
  z.object({ to: z.literal('papers'), companyId: id }),
  z.object({ to: z.literal('practicePapers'), firmId: id, companyId: id }),
  z.object({ to: z.literal('smallSuppliers'), companyId: id }),
  z.object({ to: z.literal('notice'), companyId: id, noticeId: id }),
  z.object({ to: z.literal('cashPlan'), companyId: id }),
  z.object({ to: z.literal('cheques'), companyId: id }),
  z.object({ to: z.literal('memo'), companyId: id, memoId: id }),
  z.object({ to: z.literal('months'), companyId: id }),
  z.object({ to: z.literal('practiceMonths'), firmId: id, companyId: id.optional() }),
  z.object({ to: z.literal('signOff'), companyId: id, signOffId: id }),
  z.object({ to: z.literal('practiceSignOff'), firmId: id, companyId: id, signOffId: id }),
]);
export type NotificationLink = z.infer<typeof notificationLink>;

export const notificationParams = z.object({
  documentType: z.string().optional(),
  /** Document number, else null when it has none yet. */
  number: z.string().nullable().optional(),
  party: z.string().nullable().optional(),
  ref: z.string().optional(),
  title: z.string().optional(),
  count: z.number().int().optional(),
  /** YYYY-MM-DD */
  dueOn: z.string().optional(),
  returnType: z.enum(['gstr1', 'gstr3b']).optional(),
  /** A month (YYYY-MM), a GST quarter (YYYY-Qn), or a financial year (2026-27). */
  period: z.string().optional(),
  paperKind: monthPaperKind.optional(),
});
export type NotificationParams = z.infer<typeof notificationParams>;

export const notificationView = z.object({
  id,
  kind: notificationKind,
  /** The company it is about; null for an alert that spans a firm's clients. */
  company: z.object({ id, name: z.string() }).nullable(),
  params: notificationParams,
  link: notificationLink,
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
export type NotificationView = z.infer<typeof notificationView>;

export const notificationListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  unread: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
export type NotificationListQuery = z.infer<typeof notificationListQuery>;

export const notificationListResponse = paginated(notificationView);
export type NotificationListResponse = z.infer<typeof notificationListResponse>;

export const notificationUnreadCountView = z.object({ unread: z.number().int() });
export type NotificationUnreadCountView = z.infer<typeof notificationUnreadCountView>;

export const notificationIdParams = z.object({ id });

const preference = z.object({ topic: notificationTopic, inApp: z.boolean(), email: z.boolean() }).strict();
export const notificationPreferencesView = z.object({ preferences: z.array(preference) });
export type NotificationPreferencesView = z.infer<typeof notificationPreferencesView>;

/** Topics left out keep their current choice. */
export const updateNotificationPreferencesBody = z
  .object({
    preferences: z
      .array(preference)
      .min(1)
      .max(NOTIFICATION_TOPICS.length)
      .refine((rows) => new Set(rows.map((r) => r.topic)).size === rows.length),
  })
  .strict();
export type UpdateNotificationPreferencesBody = z.infer<typeof updateNotificationPreferencesBody>;

/** T-6102: the phone app gives its push address after sign-in. It belongs to that session and ends with it. */
export const phoneBody = z
  .object({ token: z.string().regex(/^ExponentPushToken\[[^\]\s]{1,180}\]$/), platform: z.enum(['android', 'ios']), locale: z.enum(['en', 'hi']) })
  .strict();
export type PhoneBody = z.infer<typeof phoneBody>;
