import { DEBIT_NOTE_KINDS_VIEW, PURCHASE_REGISTER_GROUPS } from '@books/shared';
import type {
  ItemWisePurchasesRow,
  PurchaseRegisterRow,
  PurchaseReturnsRegisterRow,
  SupplierSummaryRow,
} from '@books/shared';
import { useMemo } from 'react';

import {
  DocNumberCell,
  PartyStatementLink,
  RegisterNote,
  SortControl,
  VoidedToggle,
} from './registerCells.js';
import { RegisterFrame } from './RegisterFrame.js';
import {
  VOIDED_ROW,
  useGroupLabel,
  usePartyName,
  useRegisterUrl,
  useTaxLabels,
} from './registerHooks.js';
import { ReportGate } from './ReportGate.js';
import { useRegisterRange } from './useRegisterRange.js';
import {
  useItemWisePurchases,
  usePurchaseRegister,
  usePurchaseReturnsRegister,
  useSupplierSummary,
} from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatRate } from '../../shared/lib/money.js';
import { Badge, EmptyState } from '../../shared/ui/index.js';
import {
  DrillLink,
  RegisterChoiceFilter,
  RegisterGroupBy,
  RegisterPartyFilter,
  RegisterTable,
  gstSplitColumns,
  layoutRows,
} from '../../widgets/register-table/index.js';
import type { RegisterColumn } from '../../widgets/register-table/index.js';

const SORT_NET_TOTAL = ['netTotal', 'name'] as const;
const SORT_NET_TAXABLE = ['netTaxable', 'name'] as const;

// ---------------------------------------------------------- purchase register

/** `/reports/purchase-register` (T-1723 D1): posted bills with GST split, RCM and ITC, grouping and full-range totals. */
export function PurchaseRegisterPage() {
  return (
    <ReportGate reportKey="purchase_register">
      <PurchaseRegisterBody />
    </ReportGate>
  );
}

function PurchaseRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const supplierId = u.choice('supplierId');
  const includeVoided = u.flag('includeVoided');
  const groupBy = u.oneOf('groupBy', PURCHASE_REGISTER_GROUPS) ?? 'none';
  const params = { ...reg.range, ...(supplierId ? { supplierId } : {}), includeVoided, groupBy };
  const query = usePurchaseRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const groupLabel = useGroupLabel(groupBy);
  const supplierName = usePartyName(supplierId);
  const taxLabels = useTaxLabels(true);

  const columns = useMemo<RegisterColumn<PurchaseRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.billNo'),
        render: (row) => (
          <DocNumberCell
            to={`/purchase/bills/${row.data.id}`}
            permission="purchase.view"
            number={row.data.number}
            voided={row.data.status === 'voided'}
            extra={row.data.reverseCharge ? <Badge variant="warning">{t('registers.rcmChip')}</Badge> : null}
          />
        ),
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'supplierName', header: t('registers.col.supplier'), render: (row) => <PartyStatementLink partyId={row.data.supplierId}>{row.data.supplierName}</PartyStatementLink> },
      { key: 'supplierBillNumber', header: t('registers.col.supplierBillNo'), optional: true },
      { key: 'supplierBillDate', header: t('registers.col.supplierBillDate'), kind: 'date', optional: true },
      { key: 'supplierGstin', header: t('registers.col.gstin'), optional: true },
      ...gstSplitColumns<PurchaseRegisterRow>(taxLabels),
      { key: 'roundOff', header: t('registers.col.roundOff'), kind: 'money', optional: true },
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t, taxLabels],
  );

  const rows = useMemo(
    () =>
      layoutRows<PurchaseRegisterRow>(
        query.data?.data ?? [],
        (r) => r.id,
        query.data?.groups,
        groupBy === 'none' ? undefined : groupBy === 'month' ? (r) => r.date.slice(0, 7) : (r) => r.supplierId,
      ),
    [query.data, groupBy],
  );

  return (
    <RegisterFrame
      reportKey="purchase_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(supplierName ? [{ label: t('registers.summary.supplier'), value: supplierName }] : []),
        { label: t('registers.summary.groupBy'), value: t(`registers.group.${groupBy}`) },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="supplier" value={supplierId} onChange={(id) => u.setChoice('supplierId', id)} />
          <RegisterGroupBy
            value={groupBy}
            options={PURCHASE_REGISTER_GROUPS.map((g) => ({ value: g, label: t(`registers.group.${g}`) }))}
            onChange={(v) => u.setChoice('groupBy', v === 'none' ? null : v)}
          />
          <VoidedToggle checked={includeVoided} onChange={(on) => u.setFlag('includeVoided', on)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('purchaseRegister.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<PurchaseRegisterRow>
            reportKey="purchase_register"
            caption={t('purchaseRegister.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalBills', { count: query.data.total })}
            groupLabel={groupLabel}
            rowClassName={(row) => (row.kind === 'data' && row.data.status === 'voided' ? VOIDED_ROW : undefined)}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={<RegisterNote voided={includeVoided} grouped={groupBy !== 'none'} />}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

// -------------------------------------------------------------- purchase returns

/** `/reports/purchase-returns` (T-1723 D1): posted debit notes, each naming the bill it reverses and the ITC reversed. */
export function PurchaseReturnsRegisterPage() {
  return (
    <ReportGate reportKey="purchase_returns_register">
      <PurchaseReturnsBody />
    </ReportGate>
  );
}

function PurchaseReturnsBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const supplierId = u.choice('supplierId');
  const includeVoided = u.flag('includeVoided');
  const kind = u.oneOf('kind', DEBIT_NOTE_KINDS_VIEW);
  const params = { ...reg.range, ...(supplierId ? { supplierId } : {}), ...(kind ? { kind } : {}), includeVoided };
  const query = usePurchaseReturnsRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const supplierName = usePartyName(supplierId);
  const taxLabels = useTaxLabels();

  const columns = useMemo<RegisterColumn<PurchaseReturnsRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.debitNoteNo'),
        render: (row) => (
          <DocNumberCell to={`/purchase/debit-notes/${row.data.id}`} permission="purchase.view" number={row.data.number} voided={row.data.status === 'voided'} />
        ),
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'supplierName', header: t('registers.col.supplier'), render: (row) => <PartyStatementLink partyId={row.data.supplierId}>{row.data.supplierName}</PartyStatementLink> },
      { key: 'kind', header: t('registers.col.kind'), render: (row) => <Badge variant="info">{t(`registers.kind.${row.data.kind}`)}</Badge> },
      {
        key: 'originalBillNumber',
        header: t('registers.col.originalBill'),
        render: (row) =>
          row.data.originalBillId ? (
            <DrillLink to={`/purchase/bills/${row.data.originalBillId}`} permission="purchase.view">
              {row.data.originalBillNumber ?? t('registers.noNumber')}
            </DrillLink>
          ) : (
            <span className="text-text-muted">{t('registers.none')}</span>
          ),
      },
      { key: 'reason', header: t('registers.col.reason'), optional: true },
      ...gstSplitColumns<PurchaseReturnsRegisterRow>(taxLabels),
      { key: 'itcReversed', header: t('registers.col.itcReversed'), kind: 'money', optional: true },
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t, taxLabels],
  );
  const rows = useMemo(() => layoutRows<PurchaseReturnsRegisterRow>(query.data?.data ?? [], (r) => r.id, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="purchase_returns_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(supplierName ? [{ label: t('registers.summary.supplier'), value: supplierName }] : []),
        { label: t('registers.summary.kind'), value: kind ? t(`registers.kind.${kind}`) : t('registers.filter.allKinds') },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="supplier" value={supplierId} onChange={(id) => u.setChoice('supplierId', id)} />
          <RegisterChoiceFilter
            label={t('registers.filter.kind')}
            value={kind}
            allLabel={t('registers.filter.allKinds')}
            options={DEBIT_NOTE_KINDS_VIEW.map((k) => ({ value: k, label: t(`registers.kind.${k}`) }))}
            onChange={(v) => u.setChoice('kind', v)}
          />
          <VoidedToggle checked={includeVoided} onChange={(on) => u.setFlag('includeVoided', on)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('purchaseReturns.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<PurchaseReturnsRegisterRow>
            reportKey="purchase_returns_register"
            caption={t('purchaseReturns.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalCount', { count: query.data.total })}
            rowClassName={(row) => (row.data.status === 'voided' ? VOIDED_ROW : undefined)}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={<RegisterNote voided={includeVoided} grouped={false} />}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

// ------------------------------------------------------------ item-wise purchases

/** `/reports/item-wise-purchases` (T-1723 D1): per item, purchases, returns, net and the average rate. */
export function ItemWisePurchasesPage() {
  return (
    <ReportGate reportKey="item_wise_purchases">
      <ItemWisePurchasesBody />
    </ReportGate>
  );
}

function ItemWisePurchasesBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const supplierId = u.choice('supplierId');
  const sort = u.oneOf('sort', SORT_NET_TAXABLE) ?? 'netTaxable';
  const params = { ...reg.range, ...(supplierId ? { supplierId } : {}), sort };
  const query = useItemWisePurchases({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const supplierName = usePartyName(supplierId);

  const columns = useMemo<RegisterColumn<ItemWisePurchasesRow>[]>(
    () => [
      {
        key: 'itemName',
        header: t('registers.col.item'),
        render: (row) => (
          <DrillLink to={`/inventory/stock/${row.data.itemId}`} permission="inventory.view">
            {row.data.itemName}
          </DrillLink>
        ),
      },
      { key: 'hsnCode', header: t('registers.col.hsn'), optional: true },
      { key: 'unit', header: t('registers.col.unit'), optional: true },
      { key: 'purchaseQty', header: t('registers.col.purchaseQty'), kind: 'quantity' },
      { key: 'purchaseTaxable', header: t('registers.col.purchaseValue'), kind: 'money' },
      { key: 'returnQty', header: t('registers.col.returnQty'), kind: 'quantity' },
      { key: 'returnTaxable', header: t('registers.col.returnValue'), kind: 'money' },
      { key: 'netQty', header: t('registers.col.netQty'), kind: 'quantity' },
      { key: 'netTaxable', header: t('registers.col.netValue'), kind: 'money' },
      {
        key: 'averageRate',
        header: t('registers.col.averageRate'),
        align: 'right',
        optional: true,
        render: (row) => (row.data.averageRate ? formatRate(row.data.averageRate) : ''),
      },
      { key: 'tax', header: t('registers.col.netTax'), kind: 'money', optional: true },
      { key: 'billCount', header: t('registers.col.billCount'), kind: 'count', optional: true },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<ItemWisePurchasesRow>(query.data?.data ?? [], (r) => r.itemId, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="item_wise_purchases"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(supplierName ? [{ label: t('registers.summary.supplier'), value: supplierName }] : []),
        { label: t('registers.summary.sort'), value: t(`registers.sort.${sort}`) },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="supplier" value={supplierId} onChange={(id) => u.setChoice('supplierId', id)} />
          <SortControl value={sort} options={SORT_NET_TAXABLE} onChange={(v) => u.setChoice('sort', v === 'netTaxable' ? null : v)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('itemWisePurchases.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<ItemWisePurchasesRow>
            reportKey="item_wise_purchases"
            caption={t('itemWisePurchases.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalItems', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('itemWisePurchases.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

// ------------------------------------------------------------- supplier summary

/** `/reports/supplier-summary` (T-1723 D1): bills, ITC, returns and net purchases per supplier. */
export function SupplierSummaryPage() {
  return (
    <ReportGate reportKey="supplier_summary">
      <SupplierSummaryBody />
    </ReportGate>
  );
}

function SupplierSummaryBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const sort = u.oneOf('sort', SORT_NET_TOTAL) ?? 'netTotal';
  const params = { ...reg.range, sort };
  const query = useSupplierSummary({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);

  const columns = useMemo<RegisterColumn<SupplierSummaryRow>[]>(
    () => [
      { key: 'name', header: t('registers.col.supplier'), render: (row) => <PartyStatementLink partyId={row.data.supplierId}>{row.data.name}</PartyStatementLink> },
      { key: 'gstin', header: t('registers.col.gstin'), optional: true },
      { key: 'billCount', header: t('registers.col.billCount'), kind: 'count' },
      { key: 'taxable', header: t('registers.col.taxable'), kind: 'money' },
      { key: 'tax', header: t('registers.col.tax'), kind: 'money', optional: true },
      { key: 'itc', header: t('registers.col.itc'), kind: 'money', optional: true },
      { key: 'total', header: t('registers.col.billed'), kind: 'money' },
      { key: 'returnsTotal', header: t('registers.col.returns'), kind: 'money' },
      { key: 'netTotal', header: t('registers.col.netPurchases'), kind: 'money' },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<SupplierSummaryRow>(query.data?.data ?? [], (r) => r.supplierId, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="supplier_summary"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('registers.summary.sort'), value: t(`registers.sort.${sort}`) }]}
      filters={<SortControl value={sort} options={SORT_NET_TOTAL} onChange={(v) => u.setChoice('sort', v === 'netTotal' ? null : v)} />}
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('supplierSummary.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<SupplierSummaryRow>
            reportKey="supplier_summary"
            caption={t('supplierSummary.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalSuppliers', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('supplierSummary.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}
