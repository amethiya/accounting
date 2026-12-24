import { z } from 'zod';

import { isoDay, optionalDay, optionalId, optionalText, percentString, positiveMoney, positiveQuantity, quantityOrZero, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** `time` is billed by the hour; `fixed` for one agreed price. */
export const projectBilling = z.enum(['time', 'fixed']);
export type ProjectBilling = z.infer<typeof projectBilling>;
export const PROJECT_STATUSES = ['active', 'on_hold', 'done'] as const;
export const projectStatus = z.enum(PROJECT_STATUSES);
export type ProjectStatus = z.infer<typeof projectStatus>;

const projectFields = z
  .object({
    name: recordName(160),
    customerId: optionalId,
    billing: projectBilling,
    status: projectStatus.default('active'),
    startOn: optionalDay,
    endOn: optionalDay,
    contractValue: positiveMoney.nullable().default(null),
    budgetCost: positiveMoney.nullable().default(null),
    budgetHours: positiveQuantity.nullable().default(null),
    notes: optionalText(1000),
  })
  .strict();
const datesInOrder = (v: { startOn: string | null; endOn: string | null }, ctx: z.RefinementCtx) => {
  if (v.startOn && v.endOn && v.endOn < v.startOn) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endOn'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
};
export const projectBody = projectFields.superRefine(datesInOrder);
export type ProjectBody = z.infer<typeof projectBody>;
export const projectUpdateBody = projectFields.extend({ version: recordVersion }).superRefine(datesInOrder);
export type ProjectUpdateBody = z.infer<typeof projectUpdateBody>;
export const projectListQuery = recordListQuery.extend({ status: z.enum([...PROJECT_STATUSES, 'all']).default('active') });
export type ProjectListQuery = z.infer<typeof projectListQuery>;

export const projectView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  customer: refView.nullable(),
  billing: projectBilling,
  status: projectStatus,
  endOn: z.string().nullable(),
  hours: z.string(),
  /** Billable time that is on no invoice yet, at the billing rates. */
  unbilled: z.string(),
  version: z.number(),
});
export type ProjectView = z.infer<typeof projectView>;

/** Null to a person who may not see profit. */
export const projectFigures = z.object({
  revenue: z.string(),
  costs: z.string(),
  timeCost: z.string(),
  profit: z.string(),
});
export type ProjectFigures = z.infer<typeof projectFigures>;
export const projectEntryView = z.object({
  id: z.string().uuid(),
  /** Null while the invoice behind it is not posted yet. */
  voucher: z.object({ id: z.string().uuid(), number: z.string(), date: z.string(), narration: z.string().nullable() }).nullable(),
  invoiceId: z.string().uuid().nullable(),
  share: z.string(),
  income: z.string().nullable(),
  expense: z.string().nullable(),
});
export type ProjectEntryView = z.infer<typeof projectEntryView>;
export const projectDetail = projectView.extend({
  startOn: z.string().nullable(),
  contractValue: z.string().nullable(),
  budgetCost: z.string().nullable(),
  budgetHours: z.string().nullable(),
  notes: z.string().nullable(),
  figures: projectFigures.nullable(),
  entries: z.array(projectEntryView),
});
export type ProjectDetail = z.infer<typeof projectDetail>;

export const projectPersonBody = z.object({ name: recordName(120), billRate: quantityOrZero, costRate: quantityOrZero, active: z.boolean().default(true) }).strict();
export type ProjectPersonBody = z.infer<typeof projectPersonBody>;
export const projectPersonUpdateBody = projectPersonBody.extend({ version: recordVersion });
export type ProjectPersonUpdateBody = z.infer<typeof projectPersonUpdateBody>;
export const projectPersonView = z.object({ id: z.string().uuid(), name: z.string(), billRate: z.string(), costRate: z.string().nullable(), active: z.boolean(), version: z.number() });
export type ProjectPersonView = z.infer<typeof projectPersonView>;

export const projectTimeBody = z
  .object({
    projectId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED),
    personId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED),
    date: isoDay,
    hours: positiveQuantity.refine((v) => Number(v) <= 24, { message: VALIDATION_CODES.TOO_LARGE, params: { max: 24 } }),
    note: optionalText(300),
    billable: z.boolean().default(true),
  })
  .strict();
export type ProjectTimeBody = z.infer<typeof projectTimeBody>;
export const projectTimeUpdateBody = projectTimeBody.extend({ version: recordVersion });
export type ProjectTimeUpdateBody = z.infer<typeof projectTimeUpdateBody>;
export const projectTimeQuery = recordListQuery
  .omit({ search: true })
  .extend({ projectId: z.string().uuid().optional(), personId: z.string().uuid().optional(), show: z.enum(['all', 'unbilled']).default('all') });
export type ProjectTimeQuery = z.infer<typeof projectTimeQuery>;
export const projectTimeView = z.object({
  id: z.string().uuid(),
  project: refView,
  person: refView,
  date: z.string(),
  hours: z.string(),
  note: z.string().nullable(),
  billable: z.boolean(),
  amount: z.string(),
  invoice: z.object({ id: z.string().uuid(), number: z.string().nullable() }).nullable(),
  version: z.number(),
});
export type ProjectTimeView = z.infer<typeof projectTimeView>;

export const projectCandidateView = z.object({
  id: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  narration: z.string().nullable(),
  income: z.string(),
  expense: z.string(),
  /** Percent not yet given to a project. */
  shareLeft: z.string(),
});
export type ProjectCandidateView = z.infer<typeof projectCandidateView>;
export const projectEntryBody = z
  .object({ voucherId: z.string().uuid(), share: percentString.refine((v) => Number(v) > 0, VALIDATION_CODES.TOO_SMALL).default('100') })
  .strict();
export type ProjectEntryBody = z.infer<typeof projectEntryBody>;

/** Bills the chosen time, a fixed amount, or both, as one draft sales invoice. */
export const projectInvoiceBody = z
  .object({
    itemId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED),
    timeIds: z.array(z.string().uuid()).max(500).default([]),
    fixedAmount: positiveMoney.nullable().default(null),
    description: optionalText(300),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.timeIds.length === 0 && v.fixedAmount === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fixedAmount'], message: VALIDATION_CODES.REQUIRED });
  });
export type ProjectInvoiceBody = z.infer<typeof projectInvoiceBody>;

export const projectProfitRow = projectFigures.extend({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  status: projectStatus,
  hours: z.string(),
  contractValue: z.string().nullable(),
  budgetCost: z.string().nullable(),
  budgetHours: z.string().nullable(),
});
export type ProjectProfitRow = z.infer<typeof projectProfitRow>;
export const projectHoursQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type ProjectHoursQuery = z.infer<typeof projectHoursQuery>;
export const projectHoursRow = z.object({ person: refView, project: refView, hours: z.string(), billableHours: z.string(), amount: z.string() });
export type ProjectHoursRow = z.infer<typeof projectHoursRow>;
