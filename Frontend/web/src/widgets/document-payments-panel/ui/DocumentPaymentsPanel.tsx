import { Link } from 'react-router-dom';

import { BankingStatusChip, InstrumentChip, SettlementStatusChip, bankingDocumentPath, useOpenItems, useOwnDraftInvoiceReceipts, useSettlements } from '../../../entities/banking-document/index.js';
import { UnmatchedNotice } from '../../../entities/banking-on-account/index.js';
import { InvoiceReceiptDraftActions } from '../../../features/record-invoice-receipt/index.js';
import { SettleBalanceAction } from '../../../features/settle-balance/index.js';
import { bankingKindOf } from '../../../shared/api/banking.js';
import type { SettlementTargetType } from '../../../shared/api/banking.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useBankingTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney, subMoney } from '../../../shared/lib/money.js';
import { SectionCard, Skeleton, StatusChip } from '../../../shared/ui/index.js';

/** The target module's own view key holds its settlements route (T-1602 #2 to #4), so a Sales User sees receipts without any banking key. */
const VIEW_KEY: Record<SettlementTargetType, string> = { sales_invoice: 'sales.view', purchase_bill: 'purchase.view', expense: 'expenses.view' };

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export interface DocumentPaymentsPanelProps {
  targetType: SettlementTargetType;
  targetId: string;
  /**
   * The customer of an invoice (so the Sales User's own draft receipts can be edited from here), or the supplier or vendor of a bill or
   * expense. With `banking.view` it also lets the panel say when the party has money on account that is not matched yet (T-4213 D4).
   */
  party?: { id: string; name: string } | undefined;
  className?: string | undefined;
}

/**
 * Payments panel of a posted invoice, bill or payable expense (T-1612 D1): the document amount, adjustments, what was settled,
 * the balance and its status chip, and one row per receipt or payment. A row links into Banking only for `banking.view` holders.
 */
export function DocumentPaymentsPanel({ targetType, targetId, party, className }: DocumentPaymentsPanelProps) {
  const { t } = useBankingTranslation();
  const canView = usePermission(VIEW_KEY[targetType]);
  const canOpenBanking = usePermission('banking.view');
  const query = useSettlements(targetType, [targetId], canView);
  // A Sales User has no Banking access: their own draft, returned and submitted receipts come from their own list (T-1603 #12).
  const canEditOwn = usePermission('sales.edit');
  const ownDrafts = useOwnDraftInvoiceReceipts(targetType === 'sales_invoice' && canView && canEditOwn && !canOpenBanking);
  const openItems = useOpenItems(canOpenBanking && canView && party ? party.id : null, targetType === 'sales_invoice' ? 'receipt' : 'payment');
  const canOpenVoucher = usePermission('accounting.view');
  const ownById = new Map((ownDrafts.data?.data ?? []).map((r) => [r.id, r]));
  if (!canView) return null;

  const view = query.data?.get(targetId);
  const received = targetType === 'sales_invoice';
  // Paid is what the document amount, its adjustments and the balance leave over, so matches from vouchers count as well as receipts (T-4213 D4).
  const settled = view ? subMoney(subMoney(view.partyAmount, view.adjustments), view.balance) : null;
  // Money on the party's ledger from outside Banking, offered for matching only when it is the kind this document can take.
  const outside = openItems.data?.unallocatedFromOtherSources;
  const matchable = outside !== undefined && (received ? outside.startsWith('-') : isPositiveMoney(outside));
  return (
    <SectionCard
      aria-labelledby={`payments-${targetId}`}
      className={className}
      title={<span id={`payments-${targetId}`}>{received ? t('banking:payments.titleReceived') : t('banking:payments.title')}</span>}
      actions={
        view ? (
          <span className="flex flex-wrap items-center justify-end gap-2">
            {party && targetType !== 'expense' ? (
              <SettleBalanceAction target={{ targetType, id: targetId, number: view.number, party, balance: view.balance }} />
            ) : null}
            <SettlementStatusChip status={view.status} />
          </span>
        ) : undefined
      }
    >
      {query.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : query.isError || !view ? (
        <p role="alert" className="text-sm text-text-muted">
          {t('banking:payments.loadError')}{' '}
          <button type="button" className={LINK_CLASS} onClick={() => void query.refetch()}>
            {t('banking:payments.retry')}
          </button>
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-md bg-surface-muted px-2 py-2">
              <dt className="text-xs text-text-muted">{t('banking:payments.paid')}</dt>
              <dd className="text-md font-semibold tabular-nums text-text" data-testid="settlement-paid">
                {formatMoney(settled ?? '0.00')}
              </dd>
            </div>
            <div className="rounded-md bg-surface-muted px-2 py-2">
              <dt className="text-xs text-text-muted">{t('banking:payments.balance')}</dt>
              <dd className="text-md font-semibold tabular-nums text-text" data-testid="settlement-balance">
                {formatMoney(view.balance)}
              </dd>
            </div>
          </dl>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            <dt className="text-text-muted">{t('banking:payments.original')}</dt>
            <dd className="text-right tabular-nums">{formatMoney(view.partyAmount)}</dd>
            <dt className="text-text-muted">{t('banking:payments.adjustments')}</dt>
            <dd className="text-right tabular-nums">{formatMoney(view.adjustments)}</dd>
          </dl>

          {party && view && isPositiveMoney(view.balance) ? <UnmatchedNotice partyId={party.id} amount={matchable ? outside : undefined} canOpen={canOpenBanking} /> : null}

          {view.allocations.length === 0 ? (
            <p className="text-sm text-text-muted">{t('banking:payments.empty')}</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full table-auto border-collapse text-xs sm:text-sm">
                <caption className="sr-only">{t('banking:payments.caption')}</caption>
                <thead className="bg-surface-muted text-xs font-medium uppercase tracking-wide text-text-muted">
                  <tr>
                    <th scope="col" className="px-2 py-2 text-left font-medium">
                      {t('banking:payments.col.date')}
                    </th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">
                      {t('banking:payments.col.number')}
                    </th>
                    <th scope="col" className="px-2 py-2 text-left font-medium">
                      {t('banking:payments.col.mode')}
                    </th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">
                      {t('banking:payments.col.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.allocations.map((row) => {
                    const own = ownById.get(row.documentId);
                    const label = row.number ?? t('banking:payments.pendingReview');
                    return (
                      <tr key={`${row.documentId}-${row.amount}-${row.effect}`} className="border-t border-border align-top hover:bg-surface-muted">
                        <td className="px-2 py-2 tabular-nums">{formatDate(row.date)}</td>
                        <td className="px-2 py-2">
                          {row.source === 'voucher' ? (
                            <span className="flex flex-col items-start gap-1">
                              <span>
                                {t('banking:payments.matchedFrom', { type: t(`banking:onAccount.type.${row.voucherType ?? 'journal'}`), number: row.number ?? '' })}
                              </span>
                              {canOpenVoucher ? (
                                <Link to={`/accounting/vouchers/${row.voucherId ?? row.documentId}`} className={`${LINK_CLASS} break-all tabular-nums`}>
                                  {t('banking:payments.openVoucher')}
                                </Link>
                              ) : null}
                            </span>
                          ) : canOpenBanking && row.docType !== 'contra' ? (
                            <Link to={bankingDocumentPath(bankingKindOf(row.docType), row.documentId)} className={`${LINK_CLASS} break-all tabular-nums`}>
                              {label}
                            </Link>
                          ) : own ? (
                            <span className="flex flex-col items-start gap-1">
                              <BankingStatusChip status={own.status} review={own.review} />
                              {party ? <InvoiceReceiptDraftActions receipt={own} invoice={{ id: targetId, number: view.number, partyId: party.id, partyName: party.name }} /> : null}
                            </span>
                          ) : (
                            <span className={row.number ? 'break-all font-medium tabular-nums' : 'text-text-muted'}>{label}</span>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <span className="flex flex-col items-start gap-1">
                            {row.source === 'voucher' ? (
                              <StatusChip tone="info" dot={false}>
                                {t('banking:payments.onAccountChip')}
                              </StatusChip>
                            ) : (
                              <InstrumentChip value={row.instrument} />
                            )}
                            {row.chequeNumber ? <span className="text-xs text-text-muted">{t('banking:payments.chequeNo', { number: row.chequeNumber })}</span> : null}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          <span className="flex flex-col items-end gap-1">
                            <span className="font-medium">{formatMoney(row.amount)}</span>
                            {row.state === 'bounced' ? <StatusChip tone="danger" dot={false}>{t('banking:payments.bounced')}</StatusChip> : null}
                            {row.effect === 'refund' ? <StatusChip tone="warning" dot={false}>{enumLabel(t, 'bankingAllocationEffect', row.effect)}</StatusChip> : null}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}
