import { z } from 'zod';

export {
  accountingSettingsView,
  createVoucherBody,
  dayBookQuery,
  dayBookResponse,
  expectedVersionBody,
  financialYearView,
  ledgerBalancesQuery,
  ledgerBalancesResponse,
  ledgerStatementQuery,
  ledgerStatementResponse,
  reverseVoucherBody,
  setBooksStartBody,
  setPeriodLockBody,
  trialBalanceQuery,
  trialBalanceResponse,
  updateVoucherBody,
  voidVoucherBody,
  voucherDetailView,
  voucherListQuery,
  voucherSummaryView,
  voucherVersionView,
  voucherWriteView,
} from '@books/shared';
export type {
  CreateVoucherBody,
  DayBookQuery,
  ExpectedVersionBody,
  LedgerBalancesQuery,
  LedgerStatementQuery,
  ReverseVoucherBody,
  SetBooksStartBody,
  SetPeriodLockBody,
  TrialBalanceQuery,
  UpdateVoucherBody,
  VoidVoucherBody,
  VoucherListQuery,
} from '@books/shared';

export const idParams = z.object({ id: z.string().uuid() });
export type IdParams = z.infer<typeof idParams>;

export const ledgerIdParams = z.object({ ledgerId: z.string().uuid() });
export type LedgerIdParams = z.infer<typeof ledgerIdParams>;
