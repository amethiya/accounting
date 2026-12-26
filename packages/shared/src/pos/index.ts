import { z } from 'zod';

import { lotPicks, lotPickView } from '../inventory/lots.js';
import { itemTracking } from '../inventory/tracking.js';
import { isoDay, moneyOrZero, optionalId, optionalPercent, optionalText, positiveMoney, positiveQuantity, recordListQuery, recordName, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

const requiredId = z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED);

/**
 * The shop counter. A counter sale is an ordinary posted sales invoice plus one banking receipt for each way it was
 * paid; a counter return is an ordinary credit note plus the refund. The counter itself keeps the shift and its cash.
 */
export const POS_METHODS = ['cash', 'upi', 'card'] as const;
export const posMethod = z.enum(POS_METHODS);
export type PosMethod = z.infer<typeof posMethod>;

export const posSettingsBody = z
  .object({
    cashLedgerId: requiredId,
    /** The bank account each kind of payment reaches; that way of paying is not offered without one. */
    upiLedgerId: optionalId,
    cardLedgerId: optionalId,
    /** The most a cashier may take off a price without a person who can approve. Null = no limit. */
    maxDiscountPercent: optionalPercent,
    receiptNote: optionalText(300),
  })
  .strict();
export type PosSettingsBody = z.infer<typeof posSettingsBody>;
export const posSettings = z.object({
  cashLedgerId: z.string().uuid().nullable(),
  upiLedgerId: z.string().uuid().nullable(),
  cardLedgerId: z.string().uuid().nullable(),
  maxDiscountPercent: z.string().nullable(),
  receiptNote: z.string().nullable(),
});
export type PosSettings = z.infer<typeof posSettings>;

// ------------------------------------------------------------------ shifts

export const shiftOpenBody = z.object({ openingCash: moneyOrZero }).strict();
export type ShiftOpenBody = z.infer<typeof shiftOpenBody>;
export const shiftCloseBody = z.object({ countedCash: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).pipe(moneyOrZero), note: optionalText(500) }).strict();
export type ShiftCloseBody = z.infer<typeof shiftCloseBody>;
export const shiftSettleBody = z.object({ reason: recordName(500) }).strict();
export type ShiftSettleBody = z.infer<typeof shiftSettleBody>;
/** Cash put in the drawer from another account, or taken out to one. */
export const shiftCashBody = z.object({ direction: z.enum(['in', 'out']), ledgerId: requiredId, amount: positiveMoney, note: optionalText(300) }).strict();
export type ShiftCashBody = z.infer<typeof shiftCashBody>;

export const posShiftView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  person: refView,
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  openingCash: z.string(),
  /** Hidden from the cashier until the cash is counted, so the count is an honest one. */
  expectedCash: z.string().nullable(),
  countedCash: z.string().nullable(),
  /** Counted less expected: below zero is short. */
  difference: z.string().nullable(),
  /** True once a difference has been written to the books. */
  settled: z.boolean(),
});
export type PosShiftView = z.infer<typeof posShiftView>;
export const posShiftDetail = posShiftView.extend({
  note: z.string().nullable(),
  settleReason: z.string().nullable(),
  voucherId: z.string().uuid().nullable(),
  /** Sales less returns by way of paying. Null while the expected cash is hidden. */
  totals: z.array(z.object({ method: posMethod, amount: z.string() })).nullable(),
  sales: z.number(),
  returns: z.number(),
  /** The cash and bank accounts drawer cash can be moved to or from. */
  accounts: z.array(refView),
  cashMoves: z.array(z.object({ id: z.string().uuid(), direction: z.enum(['in', 'out']), ledger: z.string(), amount: z.string(), note: z.string().nullable(), at: z.string(), voucherId: z.string().uuid() })),
});
export type PosShiftDetail = z.infer<typeof posShiftDetail>;
export const posShiftListQuery = recordListQuery.extend({ show: z.enum(['all', 'open', 'differences']).default('all') });
export type PosShiftListQuery = z.infer<typeof posShiftListQuery>;

/** What the billing screen needs before the first item. */
export const posCounter = z.object({
  shift: posShiftView.nullable(),
  methods: z.array(posMethod),
  maxDiscountPercent: z.string().nullable(),
  pricesIncludeTax: z.boolean(),
  /** False until the company has a GSTIN and a cash account: sales cannot be made yet. */
  ready: z.boolean(),
});
export type PosCounter = z.infer<typeof posCounter>;

export const posItemQuery = z.object({ search: z.string().trim().max(100).optional() });
export type PosItemQuery = z.infer<typeof posItemQuery>;
export const posItem = z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string(), rate: z.string(), taxRate: z.string().nullable(), tracking: itemTracking.optional() });
export type PosItem = z.infer<typeof posItem>;
/**
 * `exact` is the item whose code or barcode was typed or scanned in full. `quantity` is what that scan stands for, in the
 * item's own unit: 12 for the barcode of a box, the weight for a label from the scale.
 */
export const posItemList = z.object({ items: z.array(posItem), exact: z.string().uuid().nullable(), quantity: z.string().optional() });
export type PosItemList = z.infer<typeof posItemList>;

// ------------------------------------------------------------------ sales

/** The screen's own mark for one sale or return. */
const clientRef = z.string().regex(/^[A-Za-z0-9-]{8,100}$/, VALIDATION_CODES.FORMAT_INVALID);
const cartLine = z
  .object({
    itemId: requiredId,
    quantity: positiveQuantity,
    /** Left out = the item's own selling price. */
    rate: z.string().pipe(moneyOrZero).nullable().default(null),
    discountPercent: optionalPercent,
    lots: lotPicks.optional(),
  })
  .strict();
export type PosCartLine = z.infer<typeof cartLine>;
const cart = {
  /** Null = a walk-in customer. */
  customerId: optionalId,
  lines: z.array(cartLine).min(1, VALIDATION_CODES.TOO_FEW).max(200, VALIDATION_CODES.TOO_MANY),
};
export const posQuoteBody = z.object(cart).strict();
export type PosQuoteBody = z.infer<typeof posQuoteBody>;
export const posQuote = z.object({
  total: z.string(),
  taxable: z.string(),
  tax: z.string(),
  discount: z.string(),
  roundOff: z.string(),
  lines: z.array(z.object({ itemId: z.string().uuid(), rate: z.string(), total: z.string() })),
});
export type PosQuote = z.infer<typeof posQuote>;

export const posSaleBody = z
  .object({
    ...cart,
    /** One value per sale, made by the screen: sending the same sale twice makes it once. */
    clientRef,
    /** The total the customer was told. A different one now is refused. */
    total: positiveMoney,
    /** For cash, the notes handed over: change is worked out from it. */
    tenders: z.array(z.object({ method: posMethod, amount: positiveMoney, reference: optionalText(40) }).strict()).max(10, VALIDATION_CODES.TOO_MANY),
    /** Leaves what is not paid on the customer's account. A walk-in customer must pay in full. */
    payLater: z.boolean().default(false),
  })
  .strict();
export type PosSaleBody = z.infer<typeof posSaleBody>;

export const posReturnBody = z
  .object({
    clientRef,
    method: posMethod,
    reference: optionalText(40),
    reason: recordName(300),
    lines: z.array(z.object({ lineId: requiredId, quantity: positiveQuantity, lots: lotPicks.optional() }).strict()).min(1, VALIDATION_CODES.TOO_FEW).max(200, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type PosReturnBody = z.infer<typeof posReturnBody>;
export const posUndoBody = z.object({ reason: recordName(500) }).strict();
export type PosUndoBody = z.infer<typeof posUndoBody>;

export const posSaleKind = z.enum(['sale', 'return']);
export type PosSaleKind = z.infer<typeof posSaleKind>;
export const posSaleView = z.object({
  id: z.string().uuid(),
  kind: posSaleKind,
  documentId: z.string().uuid(),
  number: z.string(),
  at: z.string(),
  customer: z.string(),
  person: z.string(),
  total: z.string(),
  methods: z.array(posMethod),
  undone: z.boolean(),
});
export type PosSaleView = z.infer<typeof posSaleView>;
export const posSaleListQuery = recordListQuery.extend({ shiftId: z.string().uuid().optional(), kind: z.enum(['all', 'sale', 'return']).default('all') });
export type PosSaleListQuery = z.infer<typeof posSaleListQuery>;

/** One sale or return with all a receipt needs. */
export const posSaleDetail = posSaleView.extend({
  shop: z.object({ name: z.string(), address: z.string(), gstin: z.string().nullable() }),
  customerGstin: z.string().nullable(),
  receiptNote: z.string().nullable(),
  /** The sale a return belongs to. */
  original: z.object({ id: z.string().uuid(), number: z.string() }).nullable(),
  reason: z.string().nullable(),
  /** True while the shift it was made in is open. */
  canUndo: z.boolean(),
  lines: z.array(
    z.object({
      id: z.string().uuid(),
      item: refView,
      hsnCode: z.string().nullable(),
      unit: z.string(),
      quantity: z.string(),
      rate: z.string(),
      discount: z.string(),
      taxRate: z.string(),
      total: z.string(),
      lots: z.array(lotPickView).optional(),
      /** What can still be brought back. */
      returnable: z.string(),
    }),
  ),
  totals: z.object({ taxable: z.string(), cgst: z.string(), sgst: z.string(), igst: z.string(), cess: z.string(), discount: z.string(), roundOff: z.string() }),
  tenders: z.array(z.object({ method: posMethod, amount: z.string(), reference: z.string().nullable(), documentId: z.string().uuid() })),
  /** Cash handed over and given back, for a cash sale. */
  cashReceived: z.string().nullable(),
  change: z.string(),
  /** Left on the customer's account at the time. */
  onAccount: z.string(),
});
export type PosSaleDetail = z.infer<typeof posSaleDetail>;

export const posUpiQuery = z.object({ amount: positiveMoney });
export type PosUpiQuery = z.infer<typeof posUpiQuery>;
export const posUpiCode = z.object({ code: z.object({ qr: z.string(), upiId: z.string() }).nullable() });
export type PosUpiCode = z.infer<typeof posUpiCode>;

// ------------------------------------------------------------------ report

export const posReportQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type PosReportQuery = z.infer<typeof posReportQuery>;
export const posReport = z.object({
  sales: z.number(),
  salesTotal: z.string(),
  returns: z.number(),
  returnsTotal: z.string(),
  /** Sales made on account, not paid at the counter. */
  onAccount: z.string(),
  byMethod: z.array(z.object({ method: posMethod, amount: z.string() })),
  byPerson: z.array(z.object({ person: refView, sales: z.number(), total: z.string() })),
  topItems: z.array(z.object({ item: refView, unit: z.string(), quantity: z.string(), total: z.string() })),
  /** Drawer differences not yet written to the books. */
  openDifferences: z.object({ count: z.number(), total: z.string() }),
});
export type PosReport = z.infer<typeof posReport>;
