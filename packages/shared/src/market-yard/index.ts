import { z } from 'zod';

import { activeStatus, isoDay, optionalId, optionalText, positiveQuantity, quantityOrZero, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Commission agents in an agricultural market yard: goods come in from sellers, are auctioned to buyers, and each side gets its own bill. */
export const YARD_SIDES = ['buyer', 'seller'] as const;
export const yardSide = z.enum(YARD_SIDES);
export type YardSide = z.infer<typeof yardSide>;
export const YARD_CHARGE_BASES = ['percent', 'per_bag', 'per_quintal', 'fixed'] as const;
export const yardChargeBasis = z.enum(YARD_CHARGE_BASES);
export type YardChargeBasis = z.infer<typeof yardChargeBasis>;
/** `income` is ours, such as commission; `payable` is collected for somebody else, such as market fee or labour. */
export const YARD_TREATMENTS = ['income', 'payable'] as const;
export const yardTreatment = z.enum(YARD_TREATMENTS);
export type YardTreatment = z.infer<typeof yardTreatment>;

const chargeFields = { name: recordName(60), side: yardSide, basis: yardChargeBasis, rate: positiveQuantity, treatment: yardTreatment };
const percentLimit = (v: { basis: YardChargeBasis; rate: string }, ctx: z.RefinementCtx) => {
  if (v.basis === 'percent' && Number(v.rate) > 100) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rate'], message: VALIDATION_CODES.TOO_LARGE, params: { max: 100 } });
};
export const yardChargeBody = z.object({ ...chargeFields, /** Blank makes or reuses an account with the charge's name. */ ledgerId: optionalId }).strict().superRefine(percentLimit);
export type YardChargeBody = z.infer<typeof yardChargeBody>;
/** Who pays, whose money it is and the account stay as they were first set; bills already made keep their own rates. */
export const yardChargeUpdateBody = z.object({ name: chargeFields.name, basis: chargeFields.basis, rate: chargeFields.rate, status: activeStatus, version: recordVersion }).strict().superRefine(percentLimit);
export type YardChargeUpdateBody = z.infer<typeof yardChargeUpdateBody>;
export const yardChargeView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  side: yardSide,
  basis: yardChargeBasis,
  rate: z.string(),
  treatment: yardTreatment,
  ledger: refView,
  status: activeStatus,
  version: z.number().int(),
});
export type YardChargeView = z.infer<typeof yardChargeView>;
export const yardChargeList = z.object({ data: z.array(yardChargeView) });
export type YardChargeList = z.infer<typeof yardChargeList>;

const count = z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(0, VALIDATION_CODES.TOO_SMALL).max(1_000_000, VALIDATION_CODES.TOO_LARGE);
const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid();
export const yardLotBody = z
  .object({ date: isoDay, sellerId: requiredId, itemId: requiredId, /** Zero for loose goods, which are then followed by weight. */ bags: count, /** In kg. A first weighing for bagged goods; the auction's own weight is what is billed. */ weight: quantityOrZero, vehicle: optionalText(40), note: optionalText(300) })
  .strict()
  .superRefine((v, ctx) => {
    if (v.bags === 0 && Number(v.weight) <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['weight'], message: VALIDATION_CODES.REQUIRED });
  });
export type YardLotBody = z.infer<typeof yardLotBody>;
export const yardLotStatus = z.enum(['open', 'sold', 'voided']);
export type YardLotStatus = z.infer<typeof yardLotStatus>;
export const yardLotQuery = recordListQuery.extend({ status: z.enum(['open', 'sold', 'all']).default('open') });
export type YardLotQuery = z.infer<typeof yardLotQuery>;
export const yardLotView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  date: z.string(),
  seller: refView,
  item: refView,
  bags: z.number().int(),
  weight: z.string(),
  soldBags: z.number().int(),
  soldWeight: z.string(),
  soldAmount: z.string(),
  status: yardLotStatus,
  version: z.number().int(),
});
export type YardLotView = z.infer<typeof yardLotView>;

/** The kilograms one auction rate is quoted for. */
export const YARD_RATE_UNITS = [1, 20, 40, 100] as const;
export const yardSaleBody = z
  .object({ date: isoDay, buyerId: requiredId, bags: count, weight: positiveQuantity, rate: positiveQuantity, ratePerKg: z.number().int().refine((v) => (YARD_RATE_UNITS as readonly number[]).includes(v), VALIDATION_CODES.OPTION_INVALID), version: recordVersion })
  .strict();
export type YardSaleBody = z.infer<typeof yardSaleBody>;
const billRef = z.object({ id: z.string().uuid(), code: z.string() });
export const yardSaleView = z.object({
  id: z.string().uuid(),
  lot: billRef,
  date: z.string(),
  seller: refView,
  buyer: refView,
  item: refView,
  bags: z.number().int(),
  weight: z.string(),
  rate: z.string(),
  ratePerKg: z.number().int(),
  amount: z.string(),
  buyerBill: billRef.nullable(),
  sellerBill: billRef.nullable(),
  version: z.number().int(),
});
export type YardSaleView = z.infer<typeof yardSaleView>;
export const yardLotDetail = yardLotView.extend({ vehicle: z.string().nullable(), note: z.string().nullable(), sales: z.array(yardSaleView) });
export type YardLotDetail = z.infer<typeof yardLotDetail>;

export const yardUnbilledQuery = z.object({ side: yardSide, partyId: z.string().uuid() });
export type YardUnbilledQuery = z.infer<typeof yardUnbilledQuery>;
export const yardSaleList = z.object({ data: z.array(yardSaleView) });
export type YardSaleList = z.infer<typeof yardSaleList>;
export const yardPartiesQuery = z.object({ side: yardSide });
/** Everyone with goods to bill or money open on this side. `balance` is debit-positive: below zero is money we owe them. */
export const yardPartyList = z.object({ data: z.array(z.object({ party: refView, unbilledCount: z.number().int(), unbilledAmount: z.string(), balance: z.string() })) });
export type YardPartyList = z.infer<typeof yardPartyList>;

export const YARD_BILL_MAX_SALES = 300;
const billFields = {
  side: yardSide,
  partyId: requiredId,
  date: isoDay,
  saleIds: z.array(z.string().uuid()).min(1, VALIDATION_CODES.SELECTION_REQUIRED).max(YARD_BILL_MAX_SALES),
  /** The charges of this bill with the rate used. Blank takes every active charge of the side at its own rate. */
  charges: z.array(z.object({ chargeId: requiredId, rate: positiveQuantity }).strict()).max(20).nullable().default(null),
};
export const yardBillPreviewBody = z.object(billFields).strict();
export type YardBillPreviewBody = z.infer<typeof yardBillPreviewBody>;
export const yardBillBody = z.object({ ...billFields, note: optionalText(300) }).strict();
export type YardBillBody = z.infer<typeof yardBillBody>;
export const yardBillChargeView = z.object({ chargeId: z.string().uuid(), name: z.string(), basis: yardChargeBasis, rate: z.string(), amount: z.string(), treatment: yardTreatment });
export type YardBillChargeView = z.infer<typeof yardBillChargeView>;
const billFigures = { bags: z.number().int(), weight: z.string(), goods: z.string(), charges: z.array(yardBillChargeView), chargesTotal: z.string(), /** What the buyer pays, or what the seller gets. */ total: z.string() };
export const yardBillPreview = z.object(billFigures);
export type YardBillPreview = z.infer<typeof yardBillPreview>;

export const yardBillQuery = recordListQuery.extend({ side: yardSide.optional() });
export type YardBillQuery = z.infer<typeof yardBillQuery>;
export const yardBillView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  side: yardSide,
  date: z.string(),
  party: refView,
  goods: z.string(),
  chargesTotal: z.string(),
  total: z.string(),
  voided: z.boolean(),
  version: z.number().int(),
});
export type YardBillView = z.infer<typeof yardBillView>;
export const yardBillDetail = yardBillView.extend({
  ...billFigures,
  note: z.string().nullable(),
  voidReason: z.string().nullable(),
  voucherId: z.string().uuid().nullable(),
  sales: z.array(yardSaleView),
});
export type YardBillDetail = z.infer<typeof yardBillDetail>;

export const yardRegisterQuery = z
  .object({ from: isoDay, to: isoDay })
  .refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type YardRegisterQuery = z.infer<typeof yardRegisterQuery>;
export const yardRegister = z.object({
  rows: z.array(yardSaleView),
  totals: z.object({ bags: z.number().int(), weight: z.string(), amount: z.string() }),
  /** Every charge on the bills of the period, such as the market fee to pay over. */
  charges: z.array(z.object({ id: z.string().uuid(), name: z.string(), side: yardSide, treatment: yardTreatment, goods: z.string(), amount: z.string() })),
  /** True when only the first rows are listed; the totals still cover them all. */
  cut: z.boolean(),
});
export type YardRegister = z.infer<typeof yardRegister>;
