import { z } from 'zod';

import { activeStatus, isoDay, moneyOrZero, optionalDay, optionalId, optionalText, positiveMoney, positiveQuantity, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Shares, funds and similar holdings, and the profit made on them. Tax itself is never worked out here. */
export const SCRIP_KINDS = ['listed', 'equity_fund', 'unlisted', 'other'] as const;
export const scripKind = z.enum(SCRIP_KINDS);
export type ScripKind = z.infer<typeof scripKind>;
/** Months a holding must pass to count as long-term, when the user has not said otherwise. */
export const LONG_TERM_MONTHS: Record<ScripKind, number> = { listed: 12, equity_fund: 12, unlisted: 24, other: 24 };
/** Listed shares bought before this day have a special cost rule in the tax law, which is left to the accountant. */
export const GRANDFATHERING_DAY = '2018-02-01';

/** `investment` is held for the long run; `trading` is the stock of a share trader. */
export const SHARE_PORTFOLIOS = ['investment', 'trading'] as const;
export const sharePortfolio = z.enum(SHARE_PORTFOLIOS);
export type SharePortfolio = z.infer<typeof sharePortfolio>;

const isin = optionalText(12)
  .transform((v) => (v ? v.toUpperCase() : null))
  .refine((v) => v === null || /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(v), VALIDATION_CODES.FORMAT_INVALID);
const months = z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(1, VALIDATION_CODES.TOO_SMALL).max(120, VALIDATION_CODES.TOO_LARGE).nullable().default(null);
const scripFields = { name: recordName(120), symbol: optionalText(20), isin, kind: scripKind, /** Blank takes the usual period for the kind. */ longTermMonths: months };
export const scripBody = z.object(scripFields).strict();
export type ScripBody = z.infer<typeof scripBody>;
export const scripUpdateBody = z.object({ ...scripFields, status: activeStatus, version: recordVersion }).strict();
export type ScripUpdateBody = z.infer<typeof scripUpdateBody>;
export const scripPriceBody = z.object({ price: positiveQuantity, date: isoDay, version: recordVersion }).strict();
export type ScripPriceBody = z.infer<typeof scripPriceBody>;

export const scripListQuery = recordListQuery.extend({ status: z.enum(['active', 'inactive', 'all']).default('active') });
export type ScripListQuery = z.infer<typeof scripListQuery>;
export const scripView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  symbol: z.string().nullable(),
  isin: z.string().nullable(),
  kind: scripKind,
  longTermMonths: z.number().int(),
  price: z.string().nullable(),
  priceDate: z.string().nullable(),
  status: activeStatus,
  version: z.number().int(),
});
export type ScripView = z.infer<typeof scripView>;

export const SHARE_TRADE_KINDS = ['opening', 'buy', 'sell', 'intraday', 'bonus', 'split', 'dividend'] as const;
export const shareTradeKind = z.enum(SHARE_TRADE_KINDS);
export type ShareTradeKind = z.infer<typeof shareTradeKind>;

const base = { scripId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(), portfolio: sharePortfolio, date: isoDay, reference: optionalText(60), note: optionalText(300) };
/** Money goes through the broker's account, or straight through a bank or cash account: exactly one of the two. */
const settled = { brokerId: optionalId, moneyLedgerId: optionalId };
const costs = { /** Brokerage, GST, stamp duty and exchange charges. */ charges: moneyOrZero, /** Securities transaction tax, kept apart from the cost. */ stt: moneyOrZero };
const ratio = z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(1, VALIDATION_CODES.TOO_SMALL).max(1000, VALIDATION_CODES.TOO_LARGE);

export const shareTradeBody = z
  .discriminatedUnion('kind', [
    /** Shares held before this feature was used: kept for matching, never posted. `rate` is the cost of one, charges included. */
    z.object({ kind: z.literal('opening'), ...base, quantity: positiveQuantity, rate: positiveQuantity }),
    z.object({ kind: z.literal('buy'), ...base, ...settled, ...costs, quantity: positiveQuantity, rate: positiveQuantity }),
    z.object({ kind: z.literal('sell'), ...base, ...settled, ...costs, quantity: positiveQuantity, rate: positiveQuantity }),
    /** Bought and sold on one day without delivery. */
    z.object({ kind: z.literal('intraday'), ...base, ...settled, ...costs, quantity: positiveQuantity, rate: positiveQuantity, sellRate: positiveQuantity }),
    z.object({ kind: z.literal('bonus'), ...base, quantity: positiveQuantity }),
    /** Every `splitFrom` shares become `splitTo`; the total cost stays. */
    z.object({ kind: z.literal('split'), ...base, splitFrom: ratio, splitTo: ratio }),
    /** `amount` is before tax held back. */
    z.object({ kind: z.literal('dividend'), ...base, ...settled, amount: positiveMoney, tds: moneyOrZero }),
  ])
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if ('brokerId' in v) {
      if (v.brokerId === null && v.moneyLedgerId === null) issue('moneyLedgerId', VALIDATION_CODES.REQUIRED);
      if (v.brokerId !== null && v.moneyLedgerId !== null) issue('moneyLedgerId', VALIDATION_CODES.NOT_ALLOWED);
    }
    if (v.kind === 'split' && v.splitFrom === v.splitTo) issue('splitTo', VALIDATION_CODES.INVALID);
    if (v.kind === 'dividend' && Number(v.tds) >= Number(v.amount)) issue('tds', VALIDATION_CODES.TOO_LARGE);
    if (v.kind === 'intraday' && v.portfolio !== 'trading') issue('portfolio', VALIDATION_CODES.NOT_ALLOWED);
  });
export type ShareTradeBody = z.infer<typeof shareTradeBody>;

export const shareTradeQuery = recordListQuery.extend({ scripId: z.string().uuid().optional(), kind: shareTradeKind.optional(), portfolio: sharePortfolio.optional() });
export type ShareTradeQuery = z.infer<typeof shareTradeQuery>;
export const shareTradeView = z.object({
  id: z.string().uuid(),
  code: z.string(),
  kind: shareTradeKind,
  portfolio: sharePortfolio,
  date: z.string(),
  scrip: refView,
  quantity: z.string().nullable(),
  rate: z.string().nullable(),
  sellRate: z.string().nullable(),
  splitFrom: z.number().int().nullable(),
  splitTo: z.number().int().nullable(),
  /** Quantity times rate, or the dividend before tax. */
  amount: z.string().nullable(),
  charges: z.string(),
  stt: z.string(),
  tds: z.string(),
  broker: refView.nullable(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  voucherId: z.string().uuid().nullable(),
  version: z.number().int(),
});
export type ShareTradeView = z.infer<typeof shareTradeView>;

/** One purchase, or what is left of it. */
export const shareLotView = z.object({ date: z.string(), quantity: z.string(), cost: z.string(), /** The first day a sale of it counts as long-term. */ longTermFrom: z.string() });
export type ShareLotView = z.infer<typeof shareLotView>;
export const shareHoldingView = z.object({
  scrip: scripView,
  portfolio: sharePortfolio,
  quantity: z.string(),
  cost: z.string(),
  averageCost: z.string(),
  /** Null without a price, or for a role that may not see profit. */
  value: z.string().nullable(),
  gain: z.string().nullable(),
  lots: z.array(shareLotView),
});
export type ShareHoldingView = z.infer<typeof shareHoldingView>;
export const shareHoldingsQuery = z.object({ scripId: z.string().uuid().optional() });
export type ShareHoldingsQuery = z.infer<typeof shareHoldingsQuery>;
export const shareHoldings = z.object({
  data: z.array(shareHoldingView),
  totals: z.object({ cost: z.string(), /** Cost of the holdings that have a price, so it can be set against `value`. */ pricedCost: z.string(), value: z.string().nullable(), gain: z.string().nullable(), withoutPrice: z.number().int() }),
});
export type ShareHoldings = z.infer<typeof shareHoldings>;

export const shareGainsQuery = z.object({ fyStart: optionalDay.optional() });
export type ShareGainsQuery = z.infer<typeof shareGainsQuery>;
export const shareTerm = z.enum(['short', 'long']);
export type ShareTerm = z.infer<typeof shareTerm>;
export const shareGainRow = z.object({
  id: z.string(),
  code: z.string(),
  scrip: refView,
  portfolio: sharePortfolio,
  boughtOn: z.string(),
  soldOn: z.string(),
  quantity: z.string(),
  /** Sale value less charges. */
  proceeds: z.string(),
  cost: z.string(),
  gain: z.string(),
  term: shareTerm,
  /** Bought before 1 February 2018: the tax cost can be higher than the one here. */
  grandfathered: z.boolean(),
});
export type ShareGainRow = z.infer<typeof shareGainRow>;
export const shareGains = z.object({
  fyStart: z.string(),
  fyEnd: z.string(),
  rows: z.array(shareGainRow),
  totals: z.object({ short: z.string(), long: z.string(), trading: z.string(), intraday: z.string(), dividend: z.string(), tds: z.string(), stt: z.string() }),
});
export type ShareGains = z.infer<typeof shareGains>;
