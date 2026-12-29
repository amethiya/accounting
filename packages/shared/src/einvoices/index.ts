import { z } from 'zod';

import { gstConnectStatus, governmentCancelReason, governmentNumberSource } from '../gst-connect/index.js';
import { pincodeShape } from '../masters/parties.js';
import { isoDay, optionalDay, optionalText, recordName, recordVersion } from '../module-common/index.js';
import { listQuery, paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-7102 - e-invoices. A posted invoice or credit note to a registered or foreign buyer is reported to the government,
 * which gives back a reference number (IRN) and a signed QR code to print on it. The user uploads a file and brings the
 * answer back, or the app sends it straight through the platform's GST company.
 */
export const EINVOICE_SUPPLIES = ['regular', 'sez', 'deemed_export'] as const;
export const einvoiceSupply = z.enum(EINVOICE_SUPPLIES);
export type EinvoiceSupply = z.infer<typeof einvoiceSupply>;

/** `cancelled`: the government keeps the number, so the same document can never be reported again. */
export const EINVOICE_STATUSES = ['needed', 'done', 'cancelled', 'not_needed'] as const;
export const einvoiceStatus = z.enum(EINVOICE_STATUSES);
export type EinvoiceStatus = z.infer<typeof einvoiceStatus>;

/** What the government site would refuse. Such a document is left out of the file and is not sent. */
export const EINVOICE_PROBLEMS = ['company_address', 'hsn', 'number', 'buyer_address', 'ship_address', 'country', 'sez_tax', 'too_old'] as const;
export const einvoiceProblem = z.enum(EINVOICE_PROBLEMS);
export type EinvoiceProblem = z.infer<typeof einvoiceProblem>;

export const einvoiceDocType = z.enum(['sales_invoice', 'credit_note']);
export type EinvoiceDocType = z.infer<typeof einvoiceDocType>;
export const EINVOICE_FILE_MAX = 200;
/** The portal's upload limit. */
export const EINVOICE_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const EINVOICE_ANSWER_MAX_BYTES = 10 * 1024 * 1024;

const optionalPin = z
  .string()
  .trim()
  .nullable()
  .default(null)
  .transform((v) => v || null)
  .refine((v) => v === null || pincodeShape.safeParse(v).success, VALIDATION_CODES.PINCODE_INVALID);

// ---------------------------------------------------------------- setup

export const einvoiceSettingsBody = z
  .object({
    on: z.boolean(),
    /** Documents dated earlier are left alone. */
    fromDate: optionalDay,
    /** Turnover large enough for the time limit on reporting. */
    timeLimit: z.boolean(),
  })
  .strict()
  .refine((b) => !b.on || b.fromDate !== null, { path: ['fromDate'], message: VALIDATION_CODES.REQUIRED });
export type EinvoiceSettingsBody = z.infer<typeof einvoiceSettingsBody>;

export const einvoiceSetup = z.object({
  on: z.boolean(),
  fromDate: z.string().nullable(),
  timeLimit: z.boolean(),
  /** The company said its turnover is above the limit, in its GST settings. */
  aboveLimit: z.boolean(),
  registered: z.boolean(),
  /** Address, city and PIN of the company are filled in. */
  addressComplete: z.boolean(),
  rules: z.object({ turnoverLimit: z.string(), lateDays: z.number().int(), lateTurnover: z.string(), cancelHours: z.number().int() }),
  connection: gstConnectStatus,
});
export type EinvoiceSetup = z.infer<typeof einvoiceSetup>;

// ---------------------------------------------------------------- one document

const details = {
  supply: einvoiceSupply.default('regular'),
  buyerAddress: recordName(200),
  buyerPlace: recordName(50),
  /** Null for a buyer abroad. */
  buyerPincode: optionalPin,
  shipPlace: optionalText(50),
  shipPincode: optionalPin,
  /** Two letters, such as US. Exports only. */
  countryCode: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, VALIDATION_CODES.FORMAT_INVALID).nullable().default(null).transform((v) => v || null),
  portCode: z.string().trim().toUpperCase().regex(/^([A-Z0-9]{2,10})?$/, VALIDATION_CODES.FORMAT_INVALID).nullable().default(null).transform((v) => v || null),
  shippingBillNumber: optionalText(20),
  shippingBillDate: optionalDay,
};
export const einvoiceDetailsBody = z.object({ ...details, version: recordVersion.nullable().default(null) }).strict();
export type EinvoiceDetailsBody = z.infer<typeof einvoiceDetailsBody>;

/** What the portal showed, typed by hand. The QR text is long; without it the printed invoice has no code. */
export const einvoiceNumberBody = z
  .object({
    irn: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).trim().toLowerCase().regex(/^[0-9a-f]{64}$/, VALIDATION_CODES.FORMAT_INVALID),
    ackNumber: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).trim().regex(/^\d{6,20}$/, VALIDATION_CODES.FORMAT_INVALID),
    ackDate: isoDay,
    signedQr: z.string().trim().max(8000, VALIDATION_CODES.TOO_LONG).nullable().default(null).transform((v) => v || null),
    version: recordVersion.nullable().default(null),
  })
  .strict();
export type EinvoiceNumberBody = z.infer<typeof einvoiceNumberBody>;

export const governmentCancelBody = z.object({ reasonCode: governmentCancelReason, reason: recordName(100), version: recordVersion }).strict();
export type GovernmentCancelBody = z.infer<typeof governmentCancelBody>;

const row = {
  documentId: z.string().uuid(),
  docType: einvoiceDocType,
  number: z.string().nullable(),
  date: z.string(),
  customerName: z.string(),
  customerGstin: z.string().nullable(),
  value: z.string(),
  status: einvoiceStatus,
  problems: z.array(einvoiceProblem),
  irn: z.string().nullable(),
  ackNumber: z.string().nullable(),
  ackAt: z.string().nullable(),
  hasQr: z.boolean(),
  /** The number is for practice only and means nothing to the government. */
  practice: z.boolean(),
  /** When it was last put in a file. */
  fileMadeAt: z.string().nullable(),
};
export const einvoiceRow = z.object(row);
export type EinvoiceRow = z.infer<typeof einvoiceRow>;
export const einvoiceListQuery = listQuery
  .pick({ page: true, pageSize: true })
  .extend({ from: isoDay, to: isoDay, docType: einvoiceDocType.default('sales_invoice'), status: einvoiceStatus.optional(), search: z.string().trim().max(100).optional() })
  .refine((q) => q.from <= q.to && Date.parse(q.to) - Date.parse(q.from) <= 366 * 86_400_000, { path: ['to'], message: VALIDATION_CODES.DATE_INVALID });
export type EinvoiceListQuery = z.infer<typeof einvoiceListQuery>;
export const einvoiceListResponse = paginated(einvoiceRow).extend({ counts: z.object({ needed: z.number().int(), done: z.number().int(), cancelled: z.number().int(), not_needed: z.number().int() }) });
export type EinvoiceListResponse = z.infer<typeof einvoiceListResponse>;

export const einvoiceDetail = z.object({
  ...row,
  isExport: z.boolean(),
  shipsElsewhere: z.boolean(),
  /** The saved details, or what the form starts from. */
  details: z.object({
    supply: einvoiceSupply,
    buyerAddress: z.string(),
    buyerPlace: z.string(),
    buyerPincode: z.string().nullable(),
    shipPlace: z.string().nullable(),
    shipPincode: z.string().nullable(),
    countryCode: z.string().nullable(),
    portCode: z.string().nullable(),
    shippingBillNumber: z.string().nullable(),
    shippingBillDate: z.string().nullable(),
  }),
  source: governmentNumberSource.nullable(),
  /** Until when the government still cancels it. Null when there is nothing to cancel. */
  cancelBefore: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Null until something is saved. */
  version: z.number().int().nullable(),
});
export type EinvoiceDetail = z.infer<typeof einvoiceDetail>;

export const einvoiceFileQuery = z.object({
  ids: z
    .string()
    .transform((v) => [...new Set(v.split(','))])
    .pipe(z.array(z.string().uuid()).min(1).max(EINVOICE_FILE_MAX)),
});
export type EinvoiceFileQuery = z.infer<typeof einvoiceFileQuery>;

/** Reading the portal's answer file. `different`: the QR code belongs to another invoice. */
export const EINVOICE_ANSWER_SKIPS = ['unknown_document', 'already_saved', 'different', 'incomplete'] as const;
export const einvoiceAnswerResult = z.object({
  saved: z.number().int(),
  withoutQr: z.number().int(),
  skipped: z.array(z.object({ number: z.string(), why: z.enum(EINVOICE_ANSWER_SKIPS) })),
});
export type EinvoiceAnswerResult = z.infer<typeof einvoiceAnswerResult>;
