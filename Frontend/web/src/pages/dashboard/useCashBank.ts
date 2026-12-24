import type { LedgerBalancesResponse } from '@books/shared';
import { useQueries } from '@tanstack/react-query';

import { useAllLedgerGroups } from '../../entities/ledger-group/index.js';
import { accountingKeys } from '../../shared/api/accounting.js';
import { getLedgerBalances } from '../../shared/api/accountingReports.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { absMoney, sumMoney } from '../../shared/lib/money.js';

/**
 * The two system groups the card reads. The API does not expose the seed's system key, so a group is
 * found by `isSystem` plus its seeded name (system groups cannot be renamed). If either is missing the
 * card simply lists what it found.
 */
const SYSTEM_GROUP_NAMES = ['Cash-in-Hand', 'Bank Accounts'] as const;

export interface CashBankRow {
  ledgerId: string;
  name: string;
  groupName: string;
  amount: string;
  side: 'dr' | 'cr';
}

export interface CashBankData {
  rows: CashBankRow[];
  /** Signed total as a decimal string: Dr positive, Cr negative. */
  totalAmount: string;
  totalSide: 'dr' | 'cr';
}

export function signedBalance(row: Pick<CashBankRow, 'amount' | 'side'>): string {
  return row.side === 'cr' ? `-${row.amount}` : row.amount;
}

/**
 * Balances of the ledgers under Cash-in-Hand and Bank Accounts as at `asOf`, from
 * `GET /accounting/ledger-balances?groupId=` (the server includes sub-groups). Money stays a decimal
 * string; `sumMoney` adds it exactly.
 */
export function useCashBank(asOf: string, enabled: boolean) {
  const companyKey = useCompanyKey();
  const groups = useAllLedgerGroups();
  const groupIds = SYSTEM_GROUP_NAMES.flatMap((name) => {
    const group = groups.groups.find((g) => g.isSystem && g.name === name);
    return group ? [group.id] : [];
  });
  const queries = useQueries({
    queries: groupIds.map((groupId) => {
      const params = { asOf, groupId, nonZeroOnly: true, pageSize: 200 };
      return {
        queryKey: accountingKeys.balances(companyKey, params),
        queryFn: (): Promise<LedgerBalancesResponse> => getLedgerBalances(params),
        enabled: enabled && companyKey !== '',
        retry: false,
      };
    }),
  });

  const isLoading = enabled && (groups.isLoading || queries.some((q) => q.isLoading));
  const isError = enabled && (groups.isError || queries.some((q) => q.isError));
  let data: CashBankData | null = null;
  if (enabled && !isLoading && !isError) {
    const rows: CashBankRow[] = queries.flatMap((q) =>
      (q.data?.data ?? []).map((row) => ({
        ledgerId: row.ledgerId,
        name: row.name,
        groupName: row.groupName,
        amount: row.balance.amount,
        side: row.balance.side,
      })),
    );
    const total = sumMoney(rows.map(signedBalance));
    data = { rows, totalAmount: absMoney(total), totalSide: total.startsWith('-') ? 'cr' : 'dr' };
  }
  const retry = () => {
    groups.refetch();
    for (const q of queries) void q.refetch();
  };
  return { data, isLoading, isError, retry };
}
