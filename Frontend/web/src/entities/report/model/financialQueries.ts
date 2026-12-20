import { useQuery } from '@tanstack/react-query';

import { keepPreviousAccountingData } from '../../../shared/api/accounting.js';
import {
  financialReportKeys,
  getBalanceSheet,
  getBankBook,
  getCashBook,
  getCashFlow,
  getJournalRegister,
  getProfitAndLoss,
} from '../../../shared/api/financialReports.js';
import type {
  BalanceSheetParams,
  CashBankBookParams,
  CashFlowParams,
  JournalRegisterParams,
  ProfitAndLossParams,
} from '../../../shared/api/financialReports.js';
import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

const BANK_QUERY = { status: 'active' as const, pageSize: 100, sort: 'name:asc' };

/** Cash book (T-1703 #1): `ledgerId` omitted means every cash ledger together. */
export function useCashBook(params: CashBankBookParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.cashBook(companyKey, params),
    queryFn: () => getCashBook(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

/** Bank book (T-1703 #2): the query waits for a bank ledger. */
export function useBankBook(params: CashBankBookParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.bankBook(companyKey, params),
    queryFn: () => getBankBook(params),
    enabled: Boolean(params.ledgerId),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

export function useJournalRegister(params: JournalRegisterParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.journal(companyKey, params),
    queryFn: () => getJournalRegister(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

export function useProfitAndLoss(params: ProfitAndLossParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.pnl(companyKey, params),
    queryFn: () => getProfitAndLoss(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

export function useBalanceSheet(params: BalanceSheetParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.balanceSheet(companyKey, params),
    queryFn: () => getBalanceSheet(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

export function useCashFlow(params: CashFlowParams) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: financialReportKeys.cashFlow(companyKey, params),
    queryFn: () => getCashFlow(params),
    placeholderData: keepPreviousAccountingData(companyKey),
    retry: false,
  });
}

/** The company's bank accounts as bank-book choices: the book is read off each account's control ledger. */
export function useBankLedgerOptions() {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: mastersKeys.list(companyKey, 'bank-accounts', BANK_QUERY),
    queryFn: () => listMasters('bank-accounts', BANK_QUERY),
    staleTime: 30_000,
    select: (page) =>
      page.data.flatMap((a) => (a.ledgerId ? [{ ledgerId: a.ledgerId, name: a.name, bankName: a.bankName }] : [])),
  });
}

/** Every cash ledger of the company (what an unfiltered cash book covers), for the "Cash ledger" filter. A one-row page keeps it cheap. */
export function useCashLedgerOptions(range: { dateFrom: string; dateTo: string }) {
  const companyKey = useCompanyKey();
  const params = { ...range, page: 1, pageSize: 1 };
  return useQuery({
    queryKey: [...financialReportKeys.cashBook(companyKey, params), 'ledgers'] as const,
    queryFn: () => getCashBook(params),
    staleTime: 60_000,
    select: (res) => res.ledgers,
  });
}
