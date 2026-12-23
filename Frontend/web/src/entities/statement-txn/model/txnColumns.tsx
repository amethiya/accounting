import type { StatementTxnResponse } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import type { StatementT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Badge } from '../../../shared/ui/index.js';
import { SideBadge } from '../ui/SideBadge.js';
import { TxnFlags } from '../ui/TxnFlags.js';
import { TxnRuleChip } from '../ui/TxnRuleChip.js';
import { TxnStatusChip } from '../ui/TxnStatusChip.js';
import { TxnVoucherChip } from '../ui/TxnVoucherChip.js';

/** The amount that moved, as the server's decimal string (a row is either a debit or a credit). */
export function txnAmount(txn: Pick<StatementTxnResponse, 'debit' | 'credit'>): string {
  return txn.debit ?? txn.credit ?? '0.00';
}

/** Accessible name for a row checkbox, e.g. "Select transaction 05-04-2026 ₹34,000.00". */
export function txnSelectionLabel(t: StatementT, txn: StatementTxnResponse): string {
  return t('statement:txns.row.select', { date: formatDate(txn.txnDate), amount: formatMoney(txnAmount(txn)) });
}

/** Rows the engine was unsure of get a subtle background; the flags column says why in words. */
export function txnRowClassName(txn: StatementTxnResponse): string | undefined {
  return txn.lowConfidence || txn.balanceMismatch ? 'bg-warning-subtle' : undefined;
}

export interface TxnColumnOptions {
  /** The "Assigned to" column: shown in the Assigned and All tabs. */
  showAssignedTo: boolean;
}

/** Columns for the transactions table (T-0411 WP-C). */
export function useTxnColumns({ showAssignedTo }: TxnColumnOptions): ColumnDef<StatementTxnResponse, unknown>[] {
  const { t } = useStatementTranslation();
  return useMemo(() => buildTxnColumns(t, showAssignedTo), [t, showAssignedTo]);
}

function buildTxnColumns(t: StatementT, showAssignedTo: boolean): ColumnDef<StatementTxnResponse, unknown>[] {
  const columns: ColumnDef<StatementTxnResponse, unknown>[] = [
    {
      id: 'txnDate',
      header: t('statement:txns.table.column.txnDate'),
      accessorFn: (row) => row.txnDate,
      cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.txnDate)}</span>,
      meta: { kind: 'date', mobile: 'subtitle', sortKey: 'txnDate' },
    },
    {
      id: 'narration',
      header: t('statement:txns.table.column.narration'),
      accessorFn: (row) => row.narration,
      cell: ({ row }) => (
        <span className="flex min-w-[10rem] max-w-[15rem] flex-col items-start gap-1">
          <span className="line-clamp-2 [overflow-wrap:anywhere]" title={row.original.narration}>
            {row.original.narration}
          </span>
          {row.original.reference ? <span className="truncate text-xs text-text-muted">{row.original.reference}</span> : null}
          {/* Flags live with the narration so they are always in view, never scrolled off to the right (AC 14). */}
          <TxnFlags txn={row.original} />
          <TxnRuleChip txn={row.original} />
          {/* The voucher chip shares the same always-visible spot (T-0807 D5). */}
          <TxnVoucherChip txn={row.original} />
        </span>
      ),
      meta: { mobile: 'title' },
    },
    {
      id: 'detectedParty',
      header: t('statement:txns.table.column.detectedParty'),
      accessorFn: (row) => row.detectedParty?.name ?? '',
      cell: ({ row }) => (
        <span className="flex flex-col items-start gap-1">
          {row.original.detectedParty ? (
            <span>{row.original.detectedParty.name}</span>
          ) : (
            <span className="text-text-muted">{t('statement:txns.row.unidentified')}</span>
          )}
          <span className="flex flex-wrap items-center gap-1">
            <Badge variant="neutral">{enumLabel(t, 'statementChannel', row.original.channel)}</Badge>
            <SideBadge txn={row.original} />
          </span>
        </span>
      ),
      meta: { mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('statement:txns.table.column.status'),
      accessorFn: (row) => (row.postedAt ? 'posted' : row.assignedParty ? 'assigned' : 'unassigned'),
      cell: ({ row }) => <TxnStatusChip txn={row.original} />,
      meta: { mobile: 'detail', label: t('statement:txns.table.column.status') },
    },
    {
      id: 'debit',
      header: t('statement:txns.table.column.debit'),
      accessorFn: (row) => row.debit ?? '',
      cell: ({ row }) => (row.original.debit ? <span className="text-danger">{formatMoney(row.original.debit)}</span> : <span className="text-text-subtle">—</span>),
      meta: { align: 'right', kind: 'money', mobile: 'detail', sortKey: 'amount' },
    },
    {
      id: 'credit',
      header: t('statement:txns.table.column.credit'),
      accessorFn: (row) => row.credit ?? '',
      cell: ({ row }) => (row.original.credit ? <span className="text-success">{formatMoney(row.original.credit)}</span> : <span className="text-text-subtle">—</span>),
      meta: { align: 'right', kind: 'money', mobile: 'detail' },
    },
    {
      id: 'balance',
      header: t('statement:txns.table.column.balance'),
      accessorFn: (row) => row.runningBalance ?? '',
      cell: ({ row }) =>
        row.original.runningBalance ? formatMoney(row.original.runningBalance) : <span className="text-text-subtle">—</span>,
      meta: { align: 'right', kind: 'money', mobile: 'hidden' },
    },
  ];

  if (showAssignedTo) {
    columns.push({
      id: 'assignedTo',
      header: t('statement:txns.table.column.assignedTo'),
      accessorFn: (row) => row.assignedParty?.name ?? '',
      cell: ({ row }) =>
        row.original.assignedParty ? (
          <Link
            to={`/statement/parties/${row.original.assignedParty.id}`}
            onClick={(e) => e.stopPropagation()}
            className="text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.original.assignedParty.name}
          </Link>
        ) : (
          <span className="text-text-muted">{t('statement:txns.row.notAssigned')}</span>
        ),
      meta: { mobile: 'detail' },
    });
  }

  return columns;
}
