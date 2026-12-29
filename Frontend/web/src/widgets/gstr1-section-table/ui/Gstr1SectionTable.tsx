import type { Gstr1DocRow, Gstr1HsnRow, Gstr1SectionResponse } from '@books/shared';
import { FileSearch } from 'lucide-react';

import { b2csColumns, docColumns, docsColumns, ecoColumns, hsnColumns, nilColumns, totalCells } from './columns.js';
import { filterHsnRows } from './filterHsnRows.js';
import type { HsnSplitFilter } from './filterHsnRows.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { DataTable, EmptyState, Tooltip } from '../../../shared/ui/index.js';
import type { TablePaginationConfig } from '../../../shared/ui/index.js';


export interface Gstr1SectionTableProps {
  /** The section response; `data.section` picks the column set, so a stale response never renders under the wrong columns. */
  data: Gstr1SectionResponse | undefined;
  loading: boolean;
  /** Shown in the empty state ("No documents in this section for Sep 2026"). */
  periodLabel: string;
  /** HSN only: which B2B/B2C half to show, and an HSN prefix filter. */
  hsnSplit?: HsnSplitFilter;
  hsnPrefix?: string;
  pagination?: TablePaginationConfig | undefined;
}

const noop = () => undefined;

/**
 * One table for all twelve GSTR-1 sections, each with its own column set (T-1912 D3). Presentational: the page owns the query,
 * the paging and the search. Money is formatted from the server's decimal strings; totals come from the server or `sumMoney`.
 */
export function Gstr1SectionTable({ data, loading, periodLabel, hsnSplit = 'all', hsnPrefix = '', pagination }: Gstr1SectionTableProps) {
  const { t } = useGstTranslation();

  const empty = (
    <EmptyState
      icon={FileSearch}
      variant="inline"
      title={t('gst:gstr1.empty.title', { period: periodLabel })}
      description={data ? t(`gst:gstr1.section.${data.section}.help`) : ''}
    />
  );

  if (!data) {
    return (
      <DataTable<Gstr1DocRow>
        columns={[]}
        data={[]}
        loading={loading}
        sort={null}
        onSortChange={noop}
        getRowId={(r) => r.documentId}
        emptyState={empty}
      />
    );
  }

  const common = { loading, sort: null, onSortChange: noop, emptyState: empty, maxHeight: 'none' as const, pagination };

  switch (data.section) {
    case 'b2b':
    case 'b2cl':
    case 'exp':
    case 'cdnr':
    case 'cdnur':
      return (
        <DataTable<Gstr1DocRow>
          {...common}
          columns={docColumns(t, { creditNote: data.section === 'cdnr' || data.section === 'cdnur', showGstin: data.section === 'b2b' || data.section === 'cdnr' })}
          data={data.rows}
          getRowId={(r) => r.documentId}
          {...(data.rows.length > 0 ? { totals: { label: t('gst:gstr1.totals.section'), cells: totalCells(data.totals, true) } } : {})}
        />
      );
    case 'at':
    case 'atadj':
      return (
        <DataTable
          {...common}
          columns={b2csColumns(t)}
          data={data.rows}
          getRowId={(r) => `${r.placeOfSupply}|${r.supplyType}|${r.rate}`}
          {...(data.rows.length > 0 ? { totals: { label: t('gst:gstr1.totals.section'), cells: totalCells(data.totals, false) } } : {})}
        />
      );
    case 'b2cs':
      return (
        <DataTable
          {...common}
          columns={b2csColumns(t)}
          data={data.rows}
          getRowId={(r) => `${r.placeOfSupply}|${r.supplyType}|${r.rate}`}
          {...(data.rows.length > 0
            ? {
                totals: {
                  label: (
                    <Tooltip content={t('gst:gstr1.b2csNetted')}>
                      <span tabIndex={0}>{t('gst:gstr1.totals.section')}</span>
                    </Tooltip>
                  ),
                  cells: totalCells(data.totals, false),
                },
              }
            : {})}
        />
      );
    case 'nil':
      return <DataTable {...common} columns={nilColumns(t)} data={data.rows} getRowId={(r) => r.supplyType} />;
    case 'hsn': {
      const rows = filterHsnRows(data.rows, hsnSplit, hsnPrefix);
      const filtered = hsnSplit !== 'all' || hsnPrefix.trim() !== '';
      // A filtered view totals the rows shown (summed as strings); the unfiltered page uses the server's section total.
      const totals = filtered
        ? {
            taxable: formatMoney(sumMoney(rows.map((r) => r.taxable))),
            igst: formatMoney(sumMoney(rows.map((r) => r.igst))),
            cgst: formatMoney(sumMoney(rows.map((r) => r.cgst))),
            sgst: formatMoney(sumMoney(rows.map((r) => r.sgst))),
            cess: formatMoney(sumMoney(rows.map((r) => r.cess))),
            totalValue: formatMoney(sumMoney(rows.map((r) => r.totalValue))),
          }
        : { ...totalCells(data.totals, false), totalValue: formatMoney(sumMoney(rows.map((r) => r.totalValue))) };
      return (
        <DataTable<Gstr1HsnRow>
          {...common}
          columns={hsnColumns(t, data.rows.some((r) => r.split !== null))}
          data={rows}
          getRowId={(r) => `${r.split ?? '-'}|${r.hsn}|${r.uqc}|${r.rate}`}
          {...(rows.length > 0 ? { totals: { label: t('gst:gstr1.totals.section'), cells: totals } } : {})}
        />
      );
    }
    case 'docs':
      return <DataTable {...common} columns={docsColumns(t)} data={data.rows} getRowId={(r) => `${r.docType}|${r.seriesKey}|${r.from}`} />;
    case 'eco':
      return (
        <DataTable
          {...common}
          columns={ecoColumns(t)}
          data={data.rows}
          getRowId={(r) => r.shopId}
          {...(data.rows.length > 0 ? { totals: { label: t('gst:gstr1.totals.section'), cells: totalCells(data.totals, false) } } : {})}
        />
      );
    default:
      return null;
  }
}
