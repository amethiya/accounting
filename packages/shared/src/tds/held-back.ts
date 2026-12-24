import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { TDS_FIRST_TAX_YEAR } from './compute.js';
import { unsignedMoneyString } from '../masters/common.js';

/**
 * T-5502 - tax (TDS) that customers held back before paying us. It is our money, paid to the government for us, and is
 * claimed in the company's own income tax return. This only keeps track of it; nothing is filed.
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DATE_INVALID');
const uuid = z.string().uuid();
const optionalText = (max: number) => z.string().trim().max(max).optional();

/** The certificate a customer gives (Form 16A before the 2025 Act) and the yearly tax statement (Form 26AS before it). */
export const TDS_CERTIFICATE_FORM = '131';
export const TDS_STATEMENT_FORM = '168';

/** The rate that explains why an invoice was paid short, or null. Within one rupee, because tax is rounded. */
export function heldBackRate(unpaid: string, taxable: string, rates: readonly string[]): string | null {
  const short = new Decimal(unpaid);
  if (short.lt(1)) return null;
  const hit = rates.find((r) => new Decimal(taxable).times(r).div(100).minus(short).abs().lte(1));
  return hit === undefined ? null : new Decimal(hit).toFixed(4);
}

/** draft: voucher not in the books yet. recorded: in the books. */
export const TDS_HELD_STATES = ['draft', 'recorded', 'cancelled'] as const;
/** waiting: no certificate yet. certificate: we have it. confirmed: the tax also shows in our yearly tax statement. */
export const TDS_HELD_PROOFS = ['waiting', 'certificate', 'confirmed'] as const;
export type TdsHeldProof = (typeof TDS_HELD_PROOFS)[number];

export const tdsHeldYearQuery = z.object({ taxYear: z.coerce.number().int().min(TDS_FIRST_TAX_YEAR).max(2100) });
export type TdsHeldYearQuery = z.infer<typeof tdsHeldYearQuery>;
export const tdsHeldExportQuery = tdsHeldYearQuery.extend({ confirmed: z.enum(['true', 'false']).default('false') });
export type TdsHeldExportQuery = z.infer<typeof tdsHeldExportQuery>;

export const tdsHeldEntry = z.object({
  id: uuid,
  partyId: uuid,
  partyName: z.string(),
  invoiceId: uuid.nullable(),
  invoiceNumber: z.string().nullable(),
  heldOn: day,
  tax: z.string(),
  note: z.string().nullable(),
  state: z.enum(TDS_HELD_STATES),
  proof: z.enum(TDS_HELD_PROOFS),
  customerTan: z.string().nullable(),
  certificateNumber: z.string().nullable(),
  certificateDate: day.nullable(),
  inTaxStatement: z.boolean(),
  voucherId: uuid,
  voucherNumber: z.string().nullable(),
  /** In the books but the invoice still shows this amount as unpaid. */
  unmatched: z.boolean(),
});
export type TdsHeldEntry = z.infer<typeof tdsHeldEntry>;

/** An invoice paid short by about what a known rate would hold back. */
export const tdsHeldSuggestion = z.object({
  invoiceId: uuid,
  invoiceNumber: z.string(),
  invoiceDate: day,
  partyId: uuid,
  partyName: z.string(),
  unpaid: z.string(),
  rate: z.string(),
});
export type TdsHeldSuggestion = z.infer<typeof tdsHeldSuggestion>;

export const tdsHeldResponse = z.object({
  taxYear: z.number().int(),
  total: z.string(),
  confirmed: z.string(),
  /** Certificate in hand, not yet seen in the yearly statement. */
  certificate: z.string(),
  waiting: z.string(),
  draftCount: z.number().int(),
  entries: z.array(tdsHeldEntry),
  suggestions: z.array(tdsHeldSuggestion),
  canPost: z.boolean(),
});
export type TdsHeldResponse = z.infer<typeof tdsHeldResponse>;

export const tdsHeldInvoicesQuery = z.object({ partyId: uuid });
export const tdsHeldInvoice = z.object({ id: uuid, number: z.string(), date: day, unpaid: z.string() });
export type TdsHeldInvoice = z.infer<typeof tdsHeldInvoice>;
export const tdsHeldInvoicesResponse = z.object({ items: z.array(tdsHeldInvoice) });

export const createTdsHeldBody = z.object({
  clientRef: uuid,
  partyId: uuid,
  /** Absent when the payment was for something without an invoice here, such as an advance. */
  invoiceId: uuid.optional(),
  heldOn: day,
  tax: unsignedMoneyString.refine((v) => Number(v) > 0, 'NOT_POSITIVE'),
  note: optionalText(500),
  post: z.boolean(),
});
export type CreateTdsHeldBody = z.infer<typeof createTdsHeldBody>;

export const setTdsHeldProofBody = z.object({
  customerTan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}\d{5}[A-Z]$/, 'FORMAT_INVALID')
    .nullable(),
  certificateNumber: z.string().trim().min(1).max(40).nullable(),
  certificateDate: day.nullable(),
  inTaxStatement: z.boolean(),
});
export type SetTdsHeldProofBody = z.infer<typeof setTdsHeldProofBody>;

export const tdsHeldResult = z.object({ entry: tdsHeldEntry });
export type TdsHeldResult = z.infer<typeof tdsHeldResult>;
