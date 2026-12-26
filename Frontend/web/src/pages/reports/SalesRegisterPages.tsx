import { CREDIT_NOTE_KINDS_VIEW, QUOTATION_OUTCOMES_VIEW, SALES_REGISTER_GROUPS } from '@books/shared';
import type {
  CustomerSummaryRow,
  ItemWiseSalesRow,
  QuotationRegisterRow,
  SalesRegisterRow,
  SalesReturnsRegisterRow,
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
  useCustomerSummary,
  useItemWiseSales,
  useQuotationRegister,
  useSalesRegister,
  useSalesReturnsRegister,
} from '../../entities/report/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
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

// ------------------------------------------------------------- sales register

/** `/reports/sales-register` (T-1723 D1): posted invoices with GST-split columns, grouping and full-range totals. */
export function SalesRegisterPage() {
  return (
    <ReportGate reportKey="sales_register">
      <SalesRegisterBody />
    </ReportGate>
  );
}

function SalesRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const customerId = u.choice('customerId');
  const includeVoided = u.flag('includeVoided');
  const groupBy = u.oneOf('groupBy', SALES_REGISTER_GROUPS) ?? 'none';
  const params = { ...reg.range, ...(customerId ? { customerId } : {}), includeVoided, groupBy };
  const query = useSalesRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const groupLabel = useGroupLabel(groupBy);
  const customerName = usePartyName(customerId);
  const taxLabels = useTaxLabels();

  const columns = useMemo<RegisterColumn<SalesRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.invoiceNo'),
        render: (row) => (
          <DocNumberCell to={`/sales/invoices/${row.data.id}`} permission="sales.view" number={row.data.number} voided={row.data.status === 'voided'} />
        ),
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'customerName', header: t('registers.col.customer'), render: (row) => <PartyStatementLink partyId={row.data.customerId}>{row.data.customerName}</PartyStatementLink> },
      { key: 'customerGstin', header: t('registers.col.gstin'), optional: true },
      ...gstSplitColumns<SalesRegisterRow>(taxLabels),
      { key: 'roundOff', header: t('registers.col.roundOff'), kind: 'money', optional: true },
      { key: 'tcs', header: t('registers.col.tcs'), kind: 'money', optional: true },
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
      { key: 'dueDate', header: t('registers.col.dueDate'), kind: 'date', optional: true },
    ],
    [t, taxLabels],
  );

  const rows = useMemo(
    () => layoutRows<SalesRegisterRow>(query.data?.data ?? [], (r) => r.id, query.data?.groups, groupBy === 'none' ? undefined : groupBy === 'month' ? (r) => r.date.slice(0, 7) : (r) => r.customerId),
    [query.data, groupBy],
  );

  return (
    <RegisterFrame
      reportKey="sales_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(customerName ? [{ label: t('registers.summary.customer'), value: customerName }] : []),
        { label: t('registers.summary.groupBy'), value: t(`registers.group.${groupBy}`) },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="customer" value={customerId} onChange={(id) => u.setChoice('customerId', id)} />
          <RegisterGroupBy
            value={groupBy}
            options={SALES_REGISTER_GROUPS.map((g) => ({ value: g, label: t(`registers.group.${g === 'customer' ? 'customer' : g}`) }))}
            onChange={(v) => u.setChoice('groupBy', v === 'none' ? null : v)}
          />
          <VoidedToggle checked={includeVoided} onChange={(on) => u.setFlag('includeVoided', on)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('salesRegister.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<SalesRegisterRow>
            reportKey="sales_register"
            caption={t('salesRegister.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalCount', { count: query.data.total })}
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

// --------------------------------------------------------------- sales returns

/** `/reports/sales-returns` (T-1723 D1): posted credit notes, each naming the invoice it reverses. */
export function SalesReturnsRegisterPage() {
  return (
    <ReportGate reportKey="sales_returns_register">
      <SalesReturnsBody />
    </ReportGate>
  );
}

function SalesReturnsBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const customerId = u.choice('customerId');
  const includeVoided = u.flag('includeVoided');
  const kind = u.oneOf('kind', CREDIT_NOTE_KINDS_VIEW);
  const params = { ...reg.range, ...(customerId ? { customerId } : {}), ...(kind ? { kind } : {}), includeVoided };
  const query = useSalesReturnsRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const customerName = usePartyName(customerId);
  const taxLabels = useTaxLabels();

  const columns = useMemo<RegisterColumn<SalesReturnsRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.creditNoteNo'),
        render: (row) => (
          <DocNumberCell to={`/sales/credit-notes/${row.data.id}`} permission="sales.view" number={row.data.number} voided={row.data.status === 'voided'} />
        ),
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'customerName', header: t('registers.col.customer'), render: (row) => <PartyStatementLink partyId={row.data.customerId}>{row.data.customerName}</PartyStatementLink> },
      {
        key: 'kind',
        header: t('registers.col.kind'),
        render: (row) => <Badge variant="info">{t(`registers.kind.${row.data.kind}`)}</Badge>,
      },
      {
        key: 'originalInvoiceNumber',
        header: t('registers.col.originalInvoice'),
        render: (row) =>
          row.data.originalInvoiceId ? (
            <DrillLink to={`/sales/invoices/${row.data.originalInvoiceId}`} permission="sales.view">
              {row.data.originalInvoiceNumber ?? t('registers.noNumber')}
            </DrillLink>
          ) : (
            <span className="text-text-muted">{t('registers.none')}</span>
          ),
      },
      { key: 'reason', header: t('registers.col.reason'), optional: true },
      ...gstSplitColumns<SalesReturnsRegisterRow>(taxLabels),
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t, taxLabels],
  );
  const rows = useMemo(() => layoutRows<SalesReturnsRegisterRow>(query.data?.data ?? [], (r) => r.id, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="sales_returns_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(customerName ? [{ label: t('registers.summary.customer'), value: customerName }] : []),
        { label: t('registers.summary.kind'), value: kind ? t(`registers.kind.${kind}`) : t('registers.filter.allKinds') },
        { label: t('export.summary.includeVoided'), value: includeVoided ? t('export.summary.yes') : t('export.summary.no') },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="customer" value={customerId} onChange={(id) => u.setChoice('customerId', id)} />
          <RegisterChoiceFilter
            label={t('registers.filter.kind')}
            value={kind}
            allLabel={t('registers.filter.allKinds')}
            options={CREDIT_NOTE_KINDS_VIEW.map((k) => ({ value: k, label: t(`registers.kind.${k}`) }))}
            onChange={(v) => u.setChoice('kind', v)}
          />
          <VoidedToggle checked={includeVoided} onChange={(on) => u.setFlag('includeVoided', on)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('salesReturns.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<SalesReturnsRegisterRow>
            reportKey="sales_returns_register"
            caption={t('salesReturns.caption')}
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

// ------------------------------------------------------------- item-wise sales

/** `/reports/item-wise-sales` (T-1723 D1): per item, sales, returns and net; the item name opens its stock ledger. */
export function ItemWiseSalesPage() {
  return (
    <ReportGate reportKey="item_wise_sales">
      <ItemWiseSalesBody />
    </ReportGate>
  );
}

function ItemWiseSalesBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const customerId = u.choice('customerId');
  const sort = u.oneOf('sort', SORT_NET_TAXABLE) ?? 'netTaxable';
  const params = { ...reg.range, ...(customerId ? { customerId } : {}), sort };
  const query = useItemWiseSales({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const customerName = usePartyName(customerId);

  const columns = useMemo<RegisterColumn<ItemWiseSalesRow>[]>(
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
      { key: 'salesQty', header: t('registers.col.salesQty'), kind: 'quantity' },
      { key: 'salesTaxable', header: t('registers.col.salesValue'), kind: 'money' },
      { key: 'returnQty', header: t('registers.col.returnQty'), kind: 'quantity' },
      { key: 'returnTaxable', header: t('registers.col.returnValue'), kind: 'money' },
      { key: 'netQty', header: t('registers.col.netQty'), kind: 'quantity' },
      { key: 'netTaxable', header: t('registers.col.netValue'), kind: 'money' },
      { key: 'tax', header: t('registers.col.netTax'), kind: 'money', optional: true },
      { key: 'invoiceCount', header: t('registers.col.invoiceCount'), kind: 'count', optional: true },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<ItemWiseSalesRow>(query.data?.data ?? [], (r) => r.itemId, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="item_wise_sales"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(customerName ? [{ label: t('registers.summary.customer'), value: customerName }] : []),
        { label: t('registers.summary.sort'), value: t(`registers.sort.${sort}`) },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="customer" value={customerId} onChange={(id) => u.setChoice('customerId', id)} />
          <SortControl value={sort} options={SORT_NET_TAXABLE} onChange={(v) => u.setChoice('sort', v === 'netTaxable' ? null : v)} />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('itemWiseSales.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<ItemWiseSalesRow>
            reportKey="item_wise_sales"
            caption={t('itemWiseSales.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalItems', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('itemWiseSales.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

// ----------------------------------------------------------- customer summary

/** `/reports/customer-summary` (T-1723 D1): invoices, returns and net sales per customer. */
export function CustomerSummaryPage() {
  return (
    <ReportGate reportKey="customer_summary">
      <CustomerSummaryBody />
    </ReportGate>
  );
}

function CustomerSummaryBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const sort = u.oneOf('sort', SORT_NET_TOTAL) ?? 'netTotal';
  const params = { ...reg.range, sort };
  const query = useCustomerSummary({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);

  const columns = useMemo<RegisterColumn<CustomerSummaryRow>[]>(
    () => [
      { key: 'name', header: t('registers.col.customer'), render: (row) => <PartyStatementLink partyId={row.data.customerId}>{row.data.name}</PartyStatementLink> },
      { key: 'gstin', header: t('registers.col.gstin'), optional: true },
      { key: 'invoiceCount', header: t('registers.col.invoiceCount'), kind: 'count' },
      { key: 'taxable', header: t('registers.col.taxable'), kind: 'money' },
      { key: 'tax', header: t('registers.col.tax'), kind: 'money', optional: true },
      { key: 'total', header: t('registers.col.invoiced'), kind: 'money' },
      { key: 'returnsTotal', header: t('registers.col.returns'), kind: 'money' },
      { key: 'netTotal', header: t('registers.col.netSales'), kind: 'money' },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<CustomerSummaryRow>(query.data?.data ?? [], (r) => r.customerId, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="customer_summary"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[{ label: t('registers.summary.sort'), value: t(`registers.sort.${sort}`) }]}
      filters={<SortControl value={sort} options={SORT_NET_TOTAL} onChange={(v) => u.setChoice('sort', v === 'netTotal' ? null : v)} />}
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('customerSummary.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<CustomerSummaryRow>
            reportKey="customer_summary"
            caption={t('customerSummary.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalCustomers', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('customerSummary.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}

// ------------------------------------------------------------ quotation register

const OUTCOME_TONE = { open: 'info', accepted: 'success', declined: 'danger' } as const;
const CONVERTED_PATH = { proforma_invoice: 'proformas', sales_order: 'orders', delivery_challan: 'challans', sales_invoice: 'invoices' } as const;

/** `/reports/quotation-register` (T-1723 D1): issued quotations with outcome, expiry and what each became. */
export function QuotationRegisterPage() {
  return (
    <ReportGate reportKey="quotation_register">
      <QuotationRegisterBody />
    </ReportGate>
  );
}

function QuotationRegisterBody() {
  const { t } = useAppTranslation('reports');
  const reg = useRegisterRange();
  const u = useRegisterUrl();
  const customerId = u.choice('customerId');
  const outcome = u.oneOf('outcome', QUOTATION_OUTCOMES_VIEW);
  const params = { ...reg.range, ...(customerId ? { customerId } : {}), ...(outcome ? { outcome } : {}) };
  const query = useQuotationRegister({ ...params, page: u.page, pageSize: u.pageSize }, reg.enabled);
  const customerName = usePartyName(customerId);

  const columns = useMemo<RegisterColumn<QuotationRegisterRow>[]>(
    () => [
      {
        key: 'number',
        header: t('registers.col.quotationNo'),
        render: (row) => <DocNumberCell to={`/sales/quotations/${row.data.id}`} permission="sales.view" number={row.data.number} />,
      },
      { key: 'date', header: t('registers.col.date'), kind: 'date' },
      { key: 'customerName', header: t('registers.col.customer'), render: (row) => <PartyStatementLink partyId={row.data.customerId}>{row.data.customerName}</PartyStatementLink> },
      {
        key: 'validUntil',
        header: t('registers.col.validUntil'),
        render: (row) => (
          <span className="flex flex-wrap items-center gap-2 whitespace-nowrap">
            {row.data.validUntil ? formatDate(row.data.validUntil) : <span className="text-text-muted">{t('registers.none')}</span>}
            {row.data.expired ? <Badge variant="warning">{t('quotationRegister.expired')}</Badge> : null}
          </span>
        ),
      },
      {
        key: 'outcome',
        header: t('registers.col.outcome'),
        render: (row) => <Badge variant={OUTCOME_TONE[row.data.outcome]}>{t(`registers.outcome.${row.data.outcome}`)}</Badge>,
      },
      {
        key: 'convertedTo',
        header: t('registers.col.convertedTo'),
        render: (row) =>
          row.data.convertedTo.length === 0 ? (
            <span className="text-text-muted">{t('registers.none')}</span>
          ) : (
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {row.data.convertedTo.map((c) => (
                <DrillLink key={c.id} to={`/sales/${CONVERTED_PATH[c.type]}/${c.id}`} permission="sales.view">
                  {c.number}
                </DrillLink>
              ))}
            </span>
          ),
      },
      { key: 'total', header: t('registers.col.total'), kind: 'money' },
    ],
    [t],
  );
  const rows = useMemo(() => layoutRows<QuotationRegisterRow>(query.data?.data ?? [], (r) => r.id, undefined, undefined), [query.data]);

  return (
    <RegisterFrame
      reportKey="quotation_register"
      reg={reg}
      query={query}
      exportParams={params}
      summary={[
        ...(customerName ? [{ label: t('registers.summary.customer'), value: customerName }] : []),
        { label: t('registers.summary.outcome'), value: outcome ? t(`registers.outcome.${outcome}`) : t('registers.filter.allOutcomes') },
      ]}
      filters={
        <>
          <RegisterPartyFilter role="customer" value={customerId} onChange={(id) => u.setChoice('customerId', id)} />
          <RegisterChoiceFilter
            label={t('registers.filter.outcome')}
            value={outcome}
            allLabel={t('registers.filter.allOutcomes')}
            options={QUOTATION_OUTCOMES_VIEW.map((o) => ({ value: o, label: t(`registers.outcome.${o}`) }))}
            onChange={(v) => u.setChoice('outcome', v)}
          />
        </>
      }
    >
      {query.data ? (
        query.data.data.length === 0 ? (
          <EmptyState title={t('quotationRegister.empty.title')} description={t('registers.empty.body')} />
        ) : (
          <RegisterTable<QuotationRegisterRow>
            reportKey="quotation_register"
            caption={t('quotationRegister.caption')}
            columns={columns}
            rows={rows}
            totals={query.data.totals}
            totalLabel={t('registers.totalQuotations', { count: query.data.total })}
            paging={query.data}
            onPageChange={u.onPageChange}
            onPageSizeChange={u.onPageSizeChange}
            note={t('quotationRegister.note')}
          />
        )
      ) : null}
    </RegisterFrame>
  );
}
