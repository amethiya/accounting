import { z } from 'zod';

import { paginated } from '../pagination.js';

/**
 * T-5802 - what an accounting firm charges each client, and billing a month in one go. The invoices are ordinary sales
 * invoices in the books of the firm's own company, so their number, GST and posting rules are the ones that company has.
 */
const uuid = z.string().uuid();
export const feeMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);

export const FIRM_FEE_FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;
export const firmFeeFrequency = z.enum(FIRM_FEE_FREQUENCIES);
export type FirmFeeFrequency = z.infer<typeof firmFeeFrequency>;

export const FIRM_FEE_NOTE_MAX = 150;
export const FIRM_FEES_SET_MAX = 200;
export const FIRM_FEES_BILL_MAX = 50;

export const firmFeeView = z.object({
  amount: z.string(),
  frequency: firmFeeFrequency,
  startMonth: z.string(),
  endMonth: z.string().nullable(),
  /** The words on the invoice line; null uses the service's own name. */
  description: z.string().nullable(),
  version: z.number().int(),
});
export type FirmFeeView = z.infer<typeof firmFeeView>;

/** `to_bill` and `billed` are for the month asked; `not_due` has a fee that is not billed in that month. */
export const FIRM_FEE_STATES = ['to_bill', 'billed', 'not_due', 'no_fee'] as const;
export type FirmFeeState = (typeof FIRM_FEE_STATES)[number];

export const firmFeeListQuery = z.object({
  month: feeMonth,
  state: z.enum(FIRM_FEE_STATES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
export type FirmFeeListQuery = z.infer<typeof firmFeeListQuery>;

export const firmFeeRow = z.object({
  company: z.object({ id: uuid, name: z.string() }),
  fee: firmFeeView.nullable(),
  state: z.enum(FIRM_FEE_STATES),
  period: z.object({ from: z.string(), to: z.string() }).nullable(),
  /** The invoice made for this month. `id` is null when it is in the books of a company the firm no longer bills from. */
  invoice: z.object({ id: uuid.nullable(), number: z.string().nullable(), status: z.enum(['draft', 'posted']), total: z.string() }).nullable(),
});
export type FirmFeeRow = z.infer<typeof firmFeeRow>;

export const firmFeeSettingsView = z.object({
  company: z.object({ id: uuid, name: z.string() }),
  item: z.object({ id: uuid, name: z.string() }),
  /** False when the company left the firm, or the service was switched off: choose again before billing. */
  usable: z.boolean(),
  version: z.number().int(),
});
export type FirmFeeSettingsView = z.infer<typeof firmFeeSettingsView>;

export const firmFeeListResponse = paginated(firmFeeRow).extend({
  month: z.string(),
  /** Later months cannot be billed yet. */
  currentMonth: z.string(),
  settings: firmFeeSettingsView.nullable(),
  can: z.object({ edit: z.boolean() }),
  summary: z.object({
    toBill: z.object({ count: z.number().int(), amount: z.string() }),
    billed: z.object({ count: z.number().int(), amount: z.string() }),
    notDue: z.number().int(),
    noFee: z.number().int(),
  }),
  /** Every client waiting to be billed in this month, whatever page is shown, so one press covers all of them. */
  toBillIds: z.array(uuid),
  /** The oldest of the last 12 months with fees nobody billed. */
  missed: z.object({ month: z.string(), count: z.number().int() }).nullable(),
});
export type FirmFeeListResponse = z.infer<typeof firmFeeListResponse>;

/** `PUT /practice/fees`: the same fee for one or many clients. `version` 0 = the client has no fee yet. */
export const setFirmFeesBody = z
  .object({
    clients: z
      .array(z.object({ companyId: uuid, version: z.number().int().min(0) }).strict())
      .min(1)
      .max(FIRM_FEES_SET_MAX)
      .refine((list) => new Set(list.map((c) => c.companyId)).size === list.length, 'Duplicate client.'),
    amount: z.string().regex(/^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/),
    frequency: firmFeeFrequency,
    startMonth: feeMonth,
    endMonth: feeMonth.nullable(),
    description: z.string().trim().max(FIRM_FEE_NOTE_MAX).nullable(),
  })
  .strict()
  .refine((b) => b.endMonth === null || b.endMonth >= b.startMonth, { path: ['endMonth'], message: 'The last month is before the first.' });
export type SetFirmFeesBody = z.infer<typeof setFirmFeesBody>;

export const firmFeeParams = z.object({ companyId: uuid });
export const removeFirmFeeQuery = z.object({ version: z.coerce.number().int().min(1) });

export const saveFirmFeeSettingsBody = z.object({ companyId: uuid, itemId: uuid, version: z.number().int().min(0) }).strict();
export type SaveFirmFeeSettingsBody = z.infer<typeof saveFirmFeeSettingsBody>;

/** What the settings form offers: the firm's client companies, and the services of the one picked. */
export const firmFeeOptionsQuery = z.object({ companyId: uuid.optional() });
export const firmFeeOptionsResponse = z.object({
  companies: z.array(z.object({ id: uuid, name: z.string() })),
  services: z.array(z.object({ id: uuid, name: z.string() })),
});
export type FirmFeeOptionsResponse = z.infer<typeof firmFeeOptionsResponse>;

/** `POST /firm-fees/invoices`, sent as the firm's own company. Clients already billed for the month are left alone. */
export const billFirmFeesBody = z
  .object({
    firmId: uuid,
    month: feeMonth,
    companyIds: z.array(uuid).min(1).max(FIRM_FEES_BILL_MAX),
    /** Post the invoices too, instead of leaving drafts. */
    post: z.boolean(),
  })
  .strict();
export type BillFirmFeesBody = z.infer<typeof billFirmFeesBody>;

export const billFirmFeesResponse = z.object({
  created: z.number().int(),
  posted: z.number().int(),
  /** Clients whose invoice could not be posted, so it stays a draft. */
  leftAsDraft: z.array(z.string()),
  /** No invoice: the client has no state filled in (GST needs it), or is switched off as a customer in the firm's own books. */
  notBilled: z.array(z.object({ client: z.string(), reason: z.enum(['state_missing', 'customer_inactive']) })),
});
export type BillFirmFeesResponse = z.infer<typeof billFirmFeesResponse>;
