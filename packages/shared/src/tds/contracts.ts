import { z } from 'zod';

import { TDS_FIRST_TAX_YEAR, TDS_KINDS, TDS_QUARTERS, TDS_THRESHOLD_MODES } from './compute.js';
import { rateString, unsignedMoneyString } from '../masters/common.js';

/** T-4901 (M13) - the `/tds` API. Money and rates are decimal strings. Nothing here files with the government. */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DATE_INVALID');
const uuid = z.string().uuid();
const note = z.string().trim().max(500);

export const tdsKind = z.enum(TDS_KINDS);
export const tdsQuarter = z.enum(TDS_QUARTERS);
const taxYear = z.coerce.number().int().min(TDS_FIRST_TAX_YEAR).max(2100);

export const TDS_SOURCE_TYPES = ['purchase_bill', 'expense', 'sales_invoice', 'manual'] as const;
export const tdsSourceType = z.enum(TDS_SOURCE_TYPES);
export type TdsSourceType = (typeof TDS_SOURCE_TYPES)[number];
export const tdsDocumentType = z.enum(['purchase_bill', 'expense', 'sales_invoice']);
export type TdsDocumentType = z.infer<typeof tdsDocumentType>;

export const TDS_RATE_REASONS = ['standard', 'no_pan', 'lower_certificate'] as const;
export const tdsRateReason = z.enum(TDS_RATE_REASONS);
export type TdsRateReason = (typeof TDS_RATE_REASONS)[number];

/** draft: voucher not in the books yet. recorded: in the books, tax owed. depositing: in an unposted deposit. */
export const TDS_ENTRY_STATES = ['draft', 'recorded', 'depositing', 'deposited', 'cancelled'] as const;
export const tdsEntryState = z.enum(TDS_ENTRY_STATES);
export type TdsEntryState = (typeof TDS_ENTRY_STATES)[number];

export const TDS_DEPOSIT_STATES = ['draft', 'paid', 'cancelled'] as const;
export const tdsDepositState = z.enum(TDS_DEPOSIT_STATES);
export type TdsDepositState = (typeof TDS_DEPOSIT_STATES)[number];

export const TDS_EXCLUSION_REASONS = ['not_covered', 'declaration', 'exempt_party', 'already_deducted', 'other'] as const;
export const tdsExclusionReason = z.enum(TDS_EXCLUSION_REASONS);
export type TdsExclusionReason = (typeof TDS_EXCLUSION_REASONS)[number];

// ---------------------------------------------------------------- sections and settings

export const tdsSection = z.object({
  code: z.string(),
  kind: tdsKind,
  name: z.string(),
  statuteRef: z.string(),
  oldSection: z.string(),
  rate: z.string(),
  noPanFloor: z.string(),
  thresholdMode: z.enum(TDS_THRESHOLD_MODES),
  thresholdSingle: z.string().nullable(),
  thresholdAggregate: z.string().nullable(),
  /** Contract work has one code for individuals and HUFs and another for everyone else. */
  payeeClass: z.enum(['any', 'individual_huf', 'other']),
  effectiveFrom: day,
});
export type TdsSection = z.infer<typeof tdsSection>;
export const tdsSectionsResponse = z.object({ items: z.array(tdsSection) });

export const tdsSettingsView = z.object({
  tan: z.string().nullable(),
  responsibleName: z.string().nullable(),
  responsibleDesignation: z.string().nullable(),
  version: z.number().int(),
});
export type TdsSettingsView = z.infer<typeof tdsSettingsView>;

export const updateTdsSettingsBody = z.object({
  tan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}\d{5}[A-Z]$/, 'FORMAT_INVALID')
    .nullable(),
  responsibleName: z.string().trim().min(1).max(120).nullable(),
  responsibleDesignation: z.string().trim().min(1).max(120).nullable(),
  expectedVersion: z.number().int().min(0),
});
export type UpdateTdsSettingsBody = z.infer<typeof updateTdsSettingsBody>;

// ---------------------------------------------------------------- period reads

export const tdsYearQuery = z.object({ kind: tdsKind, taxYear });
export type TdsYearQuery = z.infer<typeof tdsYearQuery>;
export const tdsPeriodQuery = tdsYearQuery.extend({ quarter: tdsQuarter });
export type TdsPeriodQuery = z.infer<typeof tdsPeriodQuery>;

export const tdsPartyRow = z.object({
  partyId: uuid,
  partyName: z.string(),
  pan: z.string().nullable(),
  sectionCode: z.string().nullable(),
  documentCount: z.number().int(),
  yearTotal: z.string(),
});
export type TdsPartyRow = z.infer<typeof tdsPartyRow>;
export const tdsPartiesResponse = z.object({ items: z.array(tdsPartyRow) });

export const tdsPartyParams = z.object({ partyId: uuid });
export const setTdsPartySectionBody = z.object({ kind: tdsKind, sectionCode: z.string().trim().max(10).nullable() });
export type SetTdsPartySectionBody = z.infer<typeof setTdsPartySectionBody>;

/** A posted bill, expense or invoice where tax is still to be recorded. */
export const tdsPendingRow = z.object({
  sourceType: tdsDocumentType,
  sourceId: uuid,
  sourceNumber: z.string().nullable(),
  documentDate: day,
  partyId: uuid,
  partyName: z.string(),
  pan: z.string().nullable(),
  sectionCode: z.string(),
  documentAmount: z.string(),
  recordedBase: z.string(),
  base: z.string(),
  rate: z.string(),
  rateReason: tdsRateReason,
  tax: z.string(),
  /** The day tax became due; later than the document when the yearly limit was passed afterwards. */
  liableOn: day,
});
export type TdsPendingRow = z.infer<typeof tdsPendingRow>;

export const tdsExclusionRow = z.object({
  sourceType: tdsDocumentType,
  sourceId: uuid,
  sourceNumber: z.string().nullable(),
  documentDate: day,
  partyName: z.string(),
  documentAmount: z.string(),
  reason: tdsExclusionReason,
  note: z.string().nullable(),
});
export type TdsExclusionRow = z.infer<typeof tdsExclusionRow>;

export const tdsPendingResponse = z.object({
  items: z.array(tdsPendingRow),
  excluded: z.array(tdsExclusionRow),
  /** Parties with documents this year and no section chosen: nothing can be worked out for them. */
  partiesWithoutSection: z.number().int(),
});
export type TdsPendingResponse = z.infer<typeof tdsPendingResponse>;

export const tdsExclusionBody = z.object({
  kind: tdsKind,
  sourceType: tdsDocumentType,
  sourceId: uuid,
  reason: tdsExclusionReason,
  note: note.optional(),
});
export type TdsExclusionBody = z.infer<typeof tdsExclusionBody>;
export const tdsExclusionParams = z.object({ kind: tdsKind, sourceType: tdsDocumentType, sourceId: uuid });
export type TdsExclusionParams = z.infer<typeof tdsExclusionParams>;

// ---------------------------------------------------------------- entries

export const tdsEntryView = z.object({
  id: uuid,
  kind: tdsKind,
  state: tdsEntryState,
  partyId: uuid,
  partyName: z.string(),
  pan: z.string().nullable(),
  sectionCode: z.string(),
  sourceType: tdsSourceType,
  sourceId: uuid.nullable(),
  sourceNumber: z.string().nullable(),
  deductionDate: day,
  base: z.string(),
  rate: z.string(),
  rateReason: tdsRateReason,
  certificateNumber: z.string().nullable(),
  tax: z.string(),
  note: z.string().nullable(),
  voucherId: uuid,
  voucherNumber: z.string().nullable(),
  depositDueOn: day,
  depositId: uuid.nullable(),
  /** In the books but not yet set against its bill, so the bill still shows the full amount as unpaid. */
  unmatched: z.boolean(),
  /** T-6707: TCS charged on the invoice itself; it goes only with the invoice. */
  onInvoice: z.boolean().optional(),
});
export type TdsEntryView = z.infer<typeof tdsEntryView>;
export const tdsEntriesResponse = z.object({ items: z.array(tdsEntryView) });

export const createTdsEntryBody = z
  .object({
    /** Made up by the client once per form, so a double click or a retry never records the tax twice. */
    clientRef: uuid,
    kind: tdsKind,
    partyId: uuid,
    sectionCode: z.string().trim().min(1).max(10),
    sourceType: tdsSourceType,
    sourceId: uuid.optional(),
    deductionDate: day,
    base: unsignedMoneyString,
    /** Only with a lower-rate certificate from the Assessing Officer (section 395); otherwise the server sets the rate. */
    certificate: z.object({ number: z.string().trim().min(1).max(30), rate: rateString }).optional(),
    note: note.optional(),
    /** true: straight into the books. false: a draft voucher for someone else to approve. */
    post: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!/[1-9]/.test(v.base)) ctx.addIssue({ code: 'custom', path: ['base'], message: 'AMOUNT_MUST_BE_POSITIVE' });
    if ((v.sourceType === 'manual') !== (v.sourceId === undefined)) ctx.addIssue({ code: 'custom', path: ['sourceId'], message: 'REQUIRED' });
    if (v.certificate?.rate.startsWith('-')) ctx.addIssue({ code: 'custom', path: ['certificate', 'rate'], message: 'RATE_NEGATIVE' });
  });
export type CreateTdsEntryBody = z.infer<typeof createTdsEntryBody>;

export const tdsEntryResult = z.object({
  entry: tdsEntryView,
  /** The deduction was matched to the bill, so its unpaid balance dropped by the tax. */
  matchedToBill: z.boolean(),
});
export type TdsEntryResult = z.infer<typeof tdsEntryResult>;

export const tdsIdParams = z.object({ id: uuid });
export const cancelTdsBody = z.object({ reason: z.string().trim().min(3).max(300) });
export type CancelTdsBody = z.infer<typeof cancelTdsBody>;

// ---------------------------------------------------------------- deposits

export const tdsDepositView = z.object({
  id: uuid,
  kind: tdsKind,
  state: tdsDepositState,
  depositDate: day,
  tax: z.string(),
  interest: z.string(),
  fee: z.string(),
  total: z.string(),
  bankLedgerId: uuid,
  bankLedgerName: z.string(),
  bsrCode: z.string().nullable(),
  challanSerial: z.string().nullable(),
  entryCount: z.number().int(),
  voucherId: uuid,
  voucherNumber: z.string().nullable(),
});
export type TdsDepositView = z.infer<typeof tdsDepositView>;
export const tdsDepositsResponse = z.object({ items: z.array(tdsDepositView) });

const bsrCode = z.string().trim().regex(/^\d{7}$/, 'FORMAT_INVALID');
const challanSerial = z.string().trim().regex(/^\d{1,5}$/, 'FORMAT_INVALID');

export const createTdsDepositBody = z.object({
  clientRef: uuid,
  kind: tdsKind,
  entryIds: z.array(uuid).min(1).max(500),
  depositDate: day,
  bankLedgerId: uuid,
  interest: unsignedMoneyString.default('0'),
  fee: unsignedMoneyString.default('0'),
  bsrCode: bsrCode.optional(),
  challanSerial: challanSerial.optional(),
  post: z.boolean(),
});
export type CreateTdsDepositBody = z.infer<typeof createTdsDepositBody>;

export const setTdsChallanBody = z.object({ bsrCode, challanSerial });
export type SetTdsChallanBody = z.infer<typeof setTdsChallanBody>;

// ---------------------------------------------------------------- quarter summary

export const tdsMonthSummary = z.object({
  month: z.string(),
  tax: z.string(),
  deposited: z.string(),
  owed: z.string(),
  dueOn: day,
  overdue: z.boolean(),
  /** What late interest would be if the money owed were paid today. */
  interestIfPaidToday: z.string(),
});

export const tdsSummaryView = z.object({
  kind: tdsKind,
  taxYear: z.number().int(),
  quarter: tdsQuarter,
  form: z.string(),
  returnDueOn: day,
  today: day,
  tax: z.string(),
  deposited: z.string(),
  owed: z.string(),
  draftCount: z.number().int(),
  pendingCount: z.number().int(),
  pendingTax: z.string(),
  partiesWithoutSection: z.number().int(),
  missingPanCount: z.number().int(),
  missingChallanCount: z.number().int(),
  tanMissing: z.boolean(),
  months: z.array(tdsMonthSummary),
  sections: z.array(z.object({ code: z.string(), name: z.string(), base: z.string(), tax: z.string(), entryCount: z.number().int() })),
  /** Whether this caller may post straight to the books, or only save drafts for approval. */
  canPost: z.boolean(),
});
export type TdsSummaryView = z.infer<typeof tdsSummaryView>;

/** T-6708: what is waiting to be paid to the government today, for the dashboard card. */
export const tdsOwed = z.object({
  kind: tdsKind,
  owed: z.string(),
  /** The last day for the oldest unpaid tax; null when nothing is unpaid. */
  payBy: day.nullable(),
  lateTax: z.string(),
  /** Interest on the late part if it is paid today. */
  interest: z.string(),
});
export type TdsOwed = z.infer<typeof tdsOwed>;
export const tdsDueView = z.object({
  today: day,
  kinds: z.array(tdsOwed.extend({ toRecord: z.number().int(), form: z.string(), returnDueOn: day })),
});
export type TdsDueView = z.infer<typeof tdsDueView>;

export const tdsExportQuery = tdsPeriodQuery.extend({ confirmed: z.enum(['true', 'false']).default('false') });
export type TdsExportQuery = z.infer<typeof tdsExportQuery>;
