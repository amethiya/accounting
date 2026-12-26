import { z } from 'zod';

import { activeStatus, isoDay, optionalId, recordListQuery, recordName, recordVersion, refView } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** A trading account of its own for each line of business. Items and ledgers are given to one line; the report splits gross profit by it. */
export const TRADING_ACCOUNTS_MAX = 20;
export const TRADING_ASSIGN_MAX = 500;

export const tradingAccountBody = z.object({ name: recordName(80) }).strict();
export type TradingAccountBody = z.infer<typeof tradingAccountBody>;
export const tradingAccountUpdateBody = z.object({ name: recordName(80), status: activeStatus, version: recordVersion }).strict();
export type TradingAccountUpdateBody = z.infer<typeof tradingAccountUpdateBody>;

export const tradingAccountView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: activeStatus,
  itemCount: z.number().int(),
  ledgerCount: z.number().int(),
  version: z.number().int(),
});
export type TradingAccountView = z.infer<typeof tradingAccountView>;
export const tradingAccountList = z.object({ data: z.array(tradingAccountView) });
export type TradingAccountList = z.infer<typeof tradingAccountList>;

/** `none` lists what no line has yet. */
export const tradingItemQuery = recordListQuery.extend({ account: z.union([z.string().uuid(), z.literal('none')]).optional() });
export type TradingItemQuery = z.infer<typeof tradingItemQuery>;
export const tradingItemView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  code: z.string().nullable(),
  itemType: z.enum(['goods', 'service']),
  account: refView.nullable(),
});
export type TradingItemView = z.infer<typeof tradingItemView>;

export const tradingSection = z.enum(['purchases', 'directExpenses', 'sales', 'directIncome']);
export type TradingSection = z.infer<typeof tradingSection>;
export const tradingLedgerView = z.object({ id: z.string().uuid(), name: z.string(), section: tradingSection, account: refView.nullable() });
export type TradingLedgerView = z.infer<typeof tradingLedgerView>;
export const tradingLedgerList = z.object({ data: z.array(tradingLedgerView) });
export type TradingLedgerList = z.infer<typeof tradingLedgerList>;

/** Gives items or ledgers to one line, or with a blank `accountId` takes them off whichever line they are on. */
export const tradingAssignBody = z
  .object({ ids: z.array(z.string().uuid()).min(1, VALIDATION_CODES.SELECTION_REQUIRED).max(TRADING_ASSIGN_MAX), accountId: optionalId })
  .strict();
export type TradingAssignBody = z.infer<typeof tradingAssignBody>;
export const tradingAssignResult = z.object({ updated: z.number().int() });

export const tradingReportQuery = z.object({ dateFrom: isoDay, dateTo: isoDay });
export type TradingReportQuery = z.infer<typeof tradingReportQuery>;
export const TRADING_REPORT_ROWS = ['openingStock', 'purchases', 'directExpenses', 'sales', 'directIncome', 'closingStock'] as const;
export type TradingReportRow = (typeof TRADING_REPORT_ROWS)[number];

export const tradingReport = z.object({
  dateFrom: z.string(),
  dateTo: z.string(),
  /** One per line of business; the last one, with no id, holds whatever belongs to no line. */
  columns: z.array(
    z.object({
      id: z.string().uuid().nullable(),
      name: z.string().nullable(),
      amounts: z.record(z.enum(TRADING_REPORT_ROWS), z.string()),
      grossProfit: z.string(),
      /** Gross profit as a share of sales; null without sales. */
      percent: z.string().nullable(),
    }),
  ),
  /** Equal to the trading part of the profit and loss account for the same dates. */
  total: z.object({ amounts: z.record(z.enum(TRADING_REPORT_ROWS), z.string()), grossProfit: z.string(), percent: z.string().nullable() }),
  costMissingCount: z.number().int(),
});
export type TradingReport = z.infer<typeof tradingReport>;
