import { type BankBookQuery, type CashBankBookResponse, type CashBookQuery, type VoucherRegisterQuery, type VoucherRegisterResponse, type AccountingSettingsView, type BalanceView, type DayBookQuery, type DayBookResponse, type FinancialYearView, type LedgerBalancesQuery, type LedgerBalancesResponse, type LedgerStatementQuery, type LedgerStatementResponse, type Paginated, type BalanceSheetQuery, type BalanceSheetResponse, type ProfitAndLossQuery, type ProfitAndLossResponse, type TrialBalanceQuery, type TrialBalanceResponse, type VoucherDetailView, type VoucherListQuery, type VoucherSummaryView, type VoucherVersionView, type VoucherWriteView } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { AccountingCtx, VoucherDetail, VoucherWarning } from './accounting.types.js';
import * as mastersService from '../masters/masters.service.js';
/** A signed amount (debit positive) as an unsigned amount and its side. Zero is shown as 0.00 Dr. */
export declare function toBalance(signed: Decimal): BalanceView;
export interface Books {
    startMonth: number;
    booksStartDate: string;
    lockedThrough: string | null;
    today: string;
    /** Start of the financial year that holds the books start date: the only one where Masters openings count for P&L ledgers. */
    firstFyStart: string;
}
export declare function loadBooks(ctx: AccountingCtx): Promise<Books>;
export declare function listVouchers(ctx: AccountingCtx, query: VoucherListQuery): Promise<Paginated<VoucherSummaryView>>;
/** Builds the full voucher view from an engine detail. `books` is passed in when the caller already has it. */
export declare function detailView(ctx: AccountingCtx, detail: VoucherDetail, books?: Books): Promise<VoucherDetailView>;
/** Non-blocking warnings for a voucher just written (T-0801 D8 / open questions Q-ACC-24, Q-ACC-25). */
export declare function warningsFor(ctx: AccountingCtx, detail: VoucherDetail, today?: string): Promise<VoucherWarning[]>;
export declare function writeView(ctx: AccountingCtx, detail: VoucherDetail): Promise<VoucherWriteView>;
export declare function getVoucherView(ctx: AccountingCtx, id: string): Promise<VoucherDetailView>;
/** Status and type of one voucher, so a route can pick the right permission and input before it writes. */
export declare function getVoucherHead(ctx: AccountingCtx, id: string): Promise<{
    status: string;
    type: VoucherDetail['type'];
    sourceType: string | null;
}>;
export declare function getHistoryView(ctx: AccountingCtx, id: string): Promise<VoucherVersionView[]>;
export declare function getSettingsView(ctx: AccountingCtx): Promise<AccountingSettingsView>;
export declare function listFinancialYears(ctx: AccountingCtx): Promise<FinancialYearView[]>;
export declare function dayBook(ctx: AccountingCtx, query: DayBookQuery): Promise<DayBookResponse>;
export declare function ledgerStatement(ctx: AccountingCtx, ledgerId: string, query: LedgerStatementQuery): Promise<LedgerStatementResponse>;
export declare function ledgerBalances(ctx: AccountingCtx, query: LedgerBalancesQuery): Promise<LedgerBalancesResponse>;
export interface Amounts {
    opening: Decimal;
    debit: Decimal;
    credit: Decimal;
    closing: Decimal;
}
/**
 * The per-ledger opening, movement and closing of a range inside one FY, exactly as the trial balance shows them
 * (same FY rules, same Masters openings, debit positive). Shared by the trial balance and the cash flow (T-1705 D4)
 * so the two can never disagree. The caller has already validated the range.
 */
export declare function ledgerAmountsForRange(ctx: AccountingCtx, b: Books, range: {
    dateFrom: string;
    dateTo: string;
}): Promise<{
    ledgers: mastersService.ReportLedger[];
    ledgerAmounts: Map<string, Amounts>;
    openingsTotal: Decimal;
    pnlOpenings: Decimal;
}>;
/**
 * D6: the trial balance always balances. Two synthetic rows are reported but
 * never posted: the difference in Masters openings, and the previous years'
 * profit or loss for a range after the first FY. `balanced` is computed from
 * the totals, not asserted; a false is a bug and is logged.
 */
export declare function trialBalance(ctx: AccountingCtx, query: TrialBalanceQuery): Promise<TrialBalanceResponse>;
/**
 * D1-D3, D5: the running statement of the money ledgers. `ledgerId` absent (cash book only) combines every cash
 * ledger into one running balance; present, it must sit under the book's own system group.
 */
export declare function cashBankBook(ctx: AccountingCtx, kind: 'cash' | 'bank', query: CashBookQuery | BankBookQuery): Promise<CashBankBookResponse>;
/**
 * D4: posted vouchers of one type with their lines and totals. Voided vouchers are listed flagged, never in the
 * totals (the totals come from `posted_voucher_lines`, which holds posted vouchers only).
 */
export declare function voucherRegister(ctx: AccountingCtx, query: VoucherRegisterQuery): Promise<VoucherRegisterResponse>;
/** Profit & Loss for a period inside one financial year (D3, D4). */
export declare function profitAndLoss(ctx: AccountingCtx, query: ProfitAndLossQuery): Promise<ProfitAndLossResponse>;
/** The balance sheet at a date, optionally beside a comparison date (D5). */
export declare function balanceSheet(ctx: AccountingCtx, query: BalanceSheetQuery): Promise<BalanceSheetResponse>;
/**
 * T-1710 D2: the signed balance (debit positive, as a 2-place decimal string) of each ledger as at `asOf`, with the
 * same financial-year and Masters-opening rules as the ledger statement. Ledgers that do not exist are absent.
 */
export declare function ledgerBalancesAsOf(ctx: AccountingCtx, ledgerIds: string[], asOf: string): Promise<Map<string, string>>;
