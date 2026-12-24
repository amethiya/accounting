import { z } from 'zod';

import { unitCostString } from '../inventory/kinds.js';
import { gstinShape, stateCodeShape } from '../masters/parties.js';
import { isoDay, moneyOrZero, optionalDay, optionalId, optionalPhone, optionalText, positiveQuantity, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** `open` stages are the company's own steps; exactly one `won` and one `lost` stage end them. */
export const leadStageKind = z.enum(['open', 'won', 'lost']);
export type LeadStageKind = z.infer<typeof leadStageKind>;
export const LEAD_SOURCES = ['referral', 'website', 'walk_in', 'phone', 'advert', 'social', 'event', 'other'] as const;
export const leadSource = z.enum(LEAD_SOURCES);
export type LeadSource = z.infer<typeof leadSource>;

export const leadStageBody = z.object({ name: recordName(60), position: z.number().int().min(1).max(99), active: z.boolean().default(true) }).strict();
export type LeadStageBody = z.infer<typeof leadStageBody>;
export const leadStageUpdateBody = leadStageBody.extend({ version: recordVersion }).strict();
export type LeadStageUpdateBody = z.infer<typeof leadStageUpdateBody>;
export const leadStageView = z.object({ id: z.string().uuid(), name: z.string(), kind: leadStageKind, position: z.number().int(), active: z.boolean(), leadCount: z.number().int(), version: z.number().int() });
export type LeadStageView = z.infer<typeof leadStageView>;

export const leadItemInput = z.object({ itemId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(), quantity: positiveQuantity, rate: unitCostString }).strict();
export type LeadItemInput = z.infer<typeof leadItemInput>;

const leadFields = z.object({
  /** The person or the business: whichever the team knows it by. */
  name: recordName(160),
  contactName: optionalText(120),
  phone: optionalPhone,
  email: z.string().trim().email(VALIDATION_CODES.EMAIL_INVALID).max(200).nullable().default(null),
  city: optionalText(80),
  source: leadSource,
  ownerId: optionalId,
  expectedValue: moneyOrZero,
  expectedOn: optionalDay,
  notes: optionalText(2000),
  items: z.array(leadItemInput).max(50, VALIDATION_CODES.TOO_MANY).default([]),
});
export const leadBody = leadFields.strict();
export type LeadBody = z.infer<typeof leadBody>;
export const leadUpdateBody = leadFields.extend({ version: recordVersion }).strict();
export type LeadUpdateBody = z.infer<typeof leadUpdateBody>;

export const leadListQuery = recordListQuery.extend({
  status: z.enum(['open', 'won', 'lost', 'all']).default('open'),
  stageId: z.string().uuid().optional(),
  source: leadSource.optional(),
  mine: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type LeadListQuery = z.infer<typeof leadListQuery>;

export const leadView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  source: leadSource,
  stage: refView.extend({ kind: leadStageKind }),
  owner: refView.nullable(),
  expectedValue: z.string(),
  expectedOn: z.string().nullable(),
  /** The next follow-up not yet done. */
  nextFollowUp: z.string().nullable(),
  createdAt: z.string(),
  version: z.number().int(),
});
export type LeadView = z.infer<typeof leadView>;

export const leadActivityKind = z.enum(['note', 'call', 'meeting', 'message', 'follow_up']);
export type LeadActivityKind = z.infer<typeof leadActivityKind>;
export const leadActivityBody = z
  .object({ kind: leadActivityKind, note: recordName(1000), dueOn: optionalDay })
  .strict()
  .superRefine((v, ctx) => {
    if (v.kind === 'follow_up' && v.dueOn === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueOn'], message: VALIDATION_CODES.REQUIRED });
    if (v.kind !== 'follow_up' && v.dueOn !== null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueOn'], message: VALIDATION_CODES.NOT_ALLOWED });
  });
export type LeadActivityBody = z.infer<typeof leadActivityBody>;
export const leadActivityView = z.object({ id: z.string().uuid(), kind: leadActivityKind, note: z.string(), dueOn: z.string().nullable(), doneAt: z.string().nullable(), by: z.string().nullable(), createdAt: z.string() });
export type LeadActivityView = z.infer<typeof leadActivityView>;

export const leadDetail = leadView.extend({
  email: z.string().nullable(),
  city: z.string().nullable(),
  notes: z.string().nullable(),
  lostReason: z.string().nullable(),
  items: z.array(z.object({ item: refView.extend({ code: z.string().nullable(), unit: z.string() }), quantity: z.string(), rate: z.string() })),
  customer: refView.nullable(),
  quotationId: z.string().uuid().nullable(),
  activities: z.array(leadActivityView),
  stageHistory: z.array(z.object({ id: z.string().uuid(), from: z.string().nullable(), to: z.string(), by: z.string().nullable(), at: z.string() })),
});
export type LeadDetail = z.infer<typeof leadDetail>;

export const leadStageMoveBody = z.object({ stageId: z.string().uuid(), lostReason: optionalText(300), version: recordVersion }).strict();
export type LeadStageMoveBody = z.infer<typeof leadStageMoveBody>;

export const leadBoard = z.object({ columns: z.array(z.object({ stage: leadStageView, value: z.string(), leads: z.array(leadView) })) });
export type LeadBoard = z.infer<typeof leadBoard>;

export const leadFollowUpView = leadActivityView.extend({ lead: refView.extend({ code: z.string(), phone: z.string().nullable() }), owner: refView.nullable(), overdue: z.boolean() });
export type LeadFollowUpView = z.infer<typeof leadFollowUpView>;

export const leadConvertBody = z
  .object({
    /** An existing customer, or null to create one from the lead. */
    customerId: optionalId,
    stateCode: stateCodeShape.nullable().default(null),
    gstin: gstinShape.nullable().default(null),
    /** Also starts a draft quotation with the lead's items. */
    quotation: z.boolean().default(false),
    version: recordVersion,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.customerId === null && v.stateCode === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['stateCode'], message: VALIDATION_CODES.REQUIRED });
  });
export type LeadConvertBody = z.infer<typeof leadConvertBody>;

export const leadReportQuery = z.object({ from: isoDay.optional(), to: isoDay.optional() });
export type LeadReportQuery = z.infer<typeof leadReportQuery>;
const reportGroup = z.object({ key: z.string(), leads: z.number().int(), won: z.number().int(), lost: z.number().int(), wonValue: z.string(), winRate: z.string().nullable() });
export const leadReport = z.object({
  from: z.string(),
  to: z.string(),
  total: reportGroup,
  /** How many of the period's leads ever reached each stage. */
  funnel: z.array(z.object({ stageId: z.string().uuid(), name: z.string(), reached: z.number().int() })),
  bySource: z.array(reportGroup),
  byOwner: z.array(reportGroup),
  lostReasons: z.array(z.object({ reason: z.string(), leads: z.number().int() })),
});
export type LeadReport = z.infer<typeof leadReport>;
