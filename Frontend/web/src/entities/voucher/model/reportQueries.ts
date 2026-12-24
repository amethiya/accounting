import { useQuery } from '@tanstack/react-query';

import { accountingKeys, keepPreviousAccountingData } from '../../../shared/api/accounting.js';
import { getDayBook, getLedgerBalances, getLedgerStatement, getTrialBalance } from '../../../shared/api/accountingReports.js';
import type { DayBookParams, LedgerBalancesParams, LedgerStatementParams, TrialBalanceParams } from '../../../shared/api/accountingReports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** The day book for a date range: vouchers with their lines, plus the range's debit and credit totals. */
export function useDayBook(params: DayBookParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.dayBook(companyKey, params),
    queryFn: () => getDayBook(params),
    placeholderData: keepPreviousAccountingData(companyKey),
  });
}

/** One ledger's statement with running balance (`null` id disables the query). */
export function useLedgerStatement(ledgerId: string | null, params: LedgerStatementParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.statement(companyKey, ledgerId ?? '', params),
    queryFn: () => getLedgerStatement(ledgerId as string, params),
    enabled: ledgerId !== null,
    placeholderData: keepPreviousAccountingData(companyKey),
  });
}

/** Ledger balances as of a date, paged and searchable. */
export function useLedgerBalances(params: LedgerBalancesParams, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.balances(companyKey, params),
    queryFn: () => getLedgerBalances(params),
    enabled,
    placeholderData: keepPreviousAccountingData(companyKey),
  });
}

/** The trial balance for a range inside one financial year. */
export function useTrialBalance(params: TrialBalanceParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: accountingKeys.trialBalance(companyKey, params),
    queryFn: () => getTrialBalance(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}
