import { z } from 'zod';
export { accountingSettingsView, createVoucherBody, dayBookQuery, dayBookResponse, expectedVersionBody, financialYearView, ledgerBalancesQuery, ledgerBalancesResponse, ledgerStatementQuery, ledgerStatementResponse, reverseVoucherBody, setBooksStartBody, setPeriodLockBody, trialBalanceQuery, trialBalanceResponse, updateVoucherBody, voidVoucherBody, voucherDetailView, voucherListQuery, voucherSummaryView, voucherVersionView, voucherWriteView, } from '@books/shared';
export const idParams = z.object({ id: z.string().uuid() });
export const ledgerIdParams = z.object({ ledgerId: z.string().uuid() });
//# sourceMappingURL=accounting.schema.js.map