import { z } from 'zod';

import { FILE_NAME_MAX } from '../files/index.js';
import { isoDay, optionalId, optionalText, positiveMoney, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Tax notices, typed in by hand: what came, by when to answer, who handles it, the papers and the reply. Nothing is sent to or read from a government site. */
export const noticeTax = z.enum(['income_tax', 'gst', 'tds', 'other']);
export type NoticeTax = z.infer<typeof noticeTax>;
export const noticeStatus = z.enum(['open', 'replied', 'closed']);
export type NoticeStatus = z.infer<typeof noticeStatus>;
export const noticeOutcome = z.enum(['no_demand', 'paid', 'appeal', 'mistake']);
export type NoticeOutcome = z.infer<typeof noticeOutcome>;
export const noticeFileKind = z.enum(['notice', 'reply', 'support']);
export type NoticeFileKind = z.infer<typeof noticeFileKind>;

export const NOTICE_SOON_DAYS = 7;
export const NOTICE_FILES_MAX = 30;

const fields = {
  tax: noticeTax,
  subject: recordName(200),
  /** The number printed on the notice. */
  reference: optionalText(80),
  section: optionalText(60),
  /** The year or month the notice is about, as written on it. */
  period: optionalText(40),
  receivedOn: isoDay,
  replyBy: isoDay,
  demand: positiveMoney.nullable().default(null),
  handlerId: optionalId,
  notes: optionalText(4000),
};
const inOrder = (v: { receivedOn: string; replyBy: string }, ctx: z.RefinementCtx) => {
  if (v.replyBy < v.receivedOn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['replyBy'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
};
export const noticeBody = z.object(fields).strict().superRefine(inOrder);
export type NoticeBody = z.infer<typeof noticeBody>;
export const noticeUpdateBody = z
  .object({ ...fields, version: recordVersion })
  .strict()
  .superRefine(inOrder);
export type NoticeUpdateBody = z.infer<typeof noticeUpdateBody>;

export const noticeReplyBody = z.object({ repliedOn: isoDay, reply: recordName(10_000), replyReference: optionalText(80), version: recordVersion }).strict();
export type NoticeReplyBody = z.infer<typeof noticeReplyBody>;
export const noticeCloseBody = z.object({ closedOn: isoDay, outcome: noticeOutcome, outcomeNote: optionalText(1000), version: recordVersion }).strict();
export type NoticeCloseBody = z.infer<typeof noticeCloseBody>;

export const noticeListQuery = recordListQuery.extend({
  /** `late` and `soon` are open notices by their reply date. */
  show: z.enum(['open', 'late', 'soon', 'replied', 'closed', 'all']).default('open'),
  tax: noticeTax.optional(),
  mine: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
export type NoticeListQuery = z.infer<typeof noticeListQuery>;

export const noticeView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  tax: noticeTax,
  subject: z.string(),
  reference: z.string().nullable(),
  receivedOn: z.string(),
  replyBy: z.string(),
  /** Days to the reply date, below zero when late; `null` once it is replied to or closed. */
  daysLeft: z.number().int().nullable(),
  demand: z.string().nullable(),
  handler: refView.nullable(),
  status: noticeStatus,
  fileCount: z.number().int(),
  version: z.number().int(),
});
export type NoticeView = z.infer<typeof noticeView>;
export const noticeListResponse = paginated(noticeView);

export const noticeFileView = z.object({
  id: z.string().uuid(),
  kind: noticeFileKind,
  fileName: z.string().max(FILE_NAME_MAX),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  uploadedBy: z.string(),
  createdAt: z.string(),
});
export type NoticeFileView = z.infer<typeof noticeFileView>;

export const noticeDetail = noticeView.extend({
  section: z.string().nullable(),
  period: z.string().nullable(),
  notes: z.string().nullable(),
  reply: z.string().nullable(),
  repliedOn: z.string().nullable(),
  replyReference: z.string().nullable(),
  closedOn: z.string().nullable(),
  outcome: noticeOutcome.nullable(),
  outcomeNote: z.string().nullable(),
  files: z.array(noticeFileView),
});
export type NoticeDetail = z.infer<typeof noticeDetail>;

export const noticeSummary = z.object({
  open: z.number().int(),
  late: z.number().int(),
  soon: z.number().int(),
  /** Asked for in notices that are not closed. */
  demand: z.string(),
});
export type NoticeSummary = z.infer<typeof noticeSummary>;

export const noticePeople = z.object({ people: z.array(refView) });
export type NoticePeople = z.infer<typeof noticePeople>;
export const noticeFileFields = z.object({ kind: noticeFileKind }).strict();
export const noticeFileParams = z.object({ id: z.string().uuid(), fileId: z.string().uuid() });
export type NoticeFileParams = z.infer<typeof noticeFileParams>;

/** Every client's notices that still need work, for the accounting firm. */
export const practiceNoticeQuery = recordListQuery.extend({ show: z.enum(['open', 'late', 'soon', 'replied', 'all']).default('open'), tax: noticeTax.optional() });
export type PracticeNoticeQuery = z.infer<typeof practiceNoticeQuery>;
export const practiceNoticeRow = noticeView.extend({ company: refView });
export type PracticeNoticeRow = z.infer<typeof practiceNoticeRow>;
export const practiceNoticeResponse = paginated(practiceNoticeRow).extend({ summary: noticeSummary });
export type PracticeNoticeResponse = z.infer<typeof practiceNoticeResponse>;

