import { z } from 'zod';
export { accountingSettingsView, createVoucherBody, dayBookQuery, dayBookResponse, expectedVersionBody, financialYearView, ledgerBalancesQuery, ledgerBalancesResponse, ledgerStatementQuery, ledgerStatementResponse, reverseVoucherBody, setBooksStartBody, setPeriodLockBody, trialBalanceQuery, trialBalanceResponse, updateVoucherBody, voidVoucherBody, voucherDetailView, voucherListQuery, voucherSummaryView, voucherVersionView, voucherWriteView, } from '@books/shared';
export type { CreateVoucherBody, DayBookQuery, ExpectedVersionBody, LedgerBalancesQuery, LedgerStatementQuery, ReverseVoucherBody, SetBooksStartBody, SetPeriodLockBody, TrialBalanceQuery, UpdateVoucherBody, VoidVoucherBody, VoucherListQuery, } from '@books/shared';
export declare const idParams: z.ZodObject<{
    id: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
}, {
    id: string;
}>;
export type IdParams = z.infer<typeof idParams>;
export declare const ledgerIdParams: z.ZodObject<{
    ledgerId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    ledgerId: string;
}, {
    ledgerId: string;
}>;
export type LedgerIdParams = z.infer<typeof ledgerIdParams>;
