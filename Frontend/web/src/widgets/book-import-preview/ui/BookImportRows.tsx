import type { BookImportRowView, BookImportView, ImportIssue, ImportRowKind } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ROW_KINDS_OF, kindName, useBookImportRows } from '../../../entities/book-import/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import type { BookImportT } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { formatDrCr, formatMoney, formatPercent, formatQuantity } from '../../../shared/lib/money.js';
import {
  ApiErrorState,
  cn,
  EmptyState,
  Pagination,
  SearchInput,
  SectionCard,
  SegmentedControl,
  Skeleton,
  StatusChip,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '../../../shared/ui/index.js';

const SHOW = ['all', 'errors', 'warnings'] as const;
type Show = (typeof SHOW)[number];

const MONEY_PARAMS = new Set(['difference', 'sheet', 'app']);
/** Where a made invoice or bill opens. */
const PAPER_PATHS: Partial<Record<ImportRowKind, string>> = { invoice: '/sales/invoices', bill: '/purchase/bills' };

function issueText(t: BookImportT, issue: ImportIssue): string {
  const say = t as unknown as (key: string, options?: object) => string;
  const params = Object.fromEntries(
    Object.entries(issue.params ?? {}).map(([k, v]) => {
      if (isIsoDate(v)) return [k, formatDate(v)];
      if (MONEY_PARAMS.has(k)) return [k, formatMoney(v)];
      return [k, k === 'field' ? say(`bookImport:sheet.field.${v}`) : v];
    }),
  );
  const code = issue.code === 'TAX_KIND_DIFFERS' ? `TAX_KIND_DIFFERS_${issue.params?.['charged'] ?? 'both'}` : issue.code;
  return say(`bookImport:issue.${code}`, params);
}

function Row({ row }: { row: BookImportRowView }) {
  const { t } = useBookImportTranslation();
  const problems = row.issues.filter((i) => i.severity === 'error').length;
  const path = row.targetId && row.action === 'create' ? PAPER_PATHS[row.kind] : undefined;
  const detail = row.kind === 'shop' ? t(`bookImport:rows.type.${row.detail as 'invoice' | 'credit_note' | 'cancelled'}`) : row.detail;
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-text">
            {path ? (
              <Link to={`${path}/${row.targetId}`} className="text-primary underline underline-offset-2">
                {row.title}
              </Link>
            ) : (
              row.title
            )}
          </p>
          <p className="text-xs text-text-muted">{[row.date ? formatDate(row.date) : '', detail].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex items-center gap-3">
          {row.amount !== null ? <span className="text-sm tabular-nums text-text">{row.side ? formatDrCr(row.amount, row.side) : formatMoney(row.amount)}</span> : null}
          {problems > 0 ? (
            <StatusChip tone="danger">{t('bookImport:preview.problems', { count: problems })}</StatusChip>
          ) : (
            <StatusChip tone={row.action === 'create' ? 'success' : 'neutral'} dot={false}>
              {t(`bookImport:rows.action.${row.action}`)}
            </StatusChip>
          )}
        </div>
      </div>
      {row.issues.map((issue, i) => (
        <p key={i} className={cn('text-sm', issue.severity === 'error' ? 'text-danger' : 'text-warning')}>
          {issueText(t, issue)}
        </p>
      ))}
      {row.lines.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-primary">{t('bookImport:rows.lines')}</summary>
          <Table bare maxHeight="none" className="mt-1 max-w-xl">
            <TableHeader>
              <tr>
                <TableColumn>{t('bookImport:rows.account')}</TableColumn>
                <TableColumn align="right">{t('bookImport:rows.debit')}</TableColumn>
                <TableColumn align="right">{t('bookImport:rows.credit')}</TableColumn>
              </tr>
            </TableHeader>
            <TableBody>
              {row.lines.map((line, i) => (
                <TableRow key={i}>
                  <TableCell>{line.account}</TableCell>
                  <TableCell kind="money">{Number(line.debit) === 0 ? '' : formatMoney(line.debit)}</TableCell>
                  <TableCell kind="money">{Number(line.credit) === 0 ? '' : formatMoney(line.credit)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      ) : null}
      {row.items.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-primary">{t('bookImport:rows.items')}</summary>
          <Table bare maxHeight="none" className="mt-1 max-w-3xl">
              <TableHeader>
                <tr>
                  <TableColumn>{t('bookImport:rows.item')}</TableColumn>
                  <TableColumn>{t('bookImport:rows.hsn')}</TableColumn>
                  <TableColumn align="right">{t('bookImport:rows.quantity')}</TableColumn>
                  <TableColumn align="right">{t('bookImport:rows.rate')}</TableColumn>
                  <TableColumn align="right">{t('bookImport:rows.taxable')}</TableColumn>
                  <TableColumn align="right">{t('bookImport:rows.tax')}</TableColumn>
                </tr>
              </TableHeader>
              <TableBody>
                {row.items.map((line, i) => (
                  <TableRow key={i}>
                    <TableCell>{line.item}</TableCell>
                    <TableCell>{line.hsn ?? '—'}</TableCell>
                    <TableCell kind="money">{formatQuantity(line.quantity)}</TableCell>
                    <TableCell kind="money">{formatPercent(line.gstRate)}</TableCell>
                    <TableCell kind="money">{formatMoney(line.taxable)}</TableCell>
                    <TableCell kind="money">{formatMoney(line.tax)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
        </details>
      ) : null}
    </li>
  );
}

/** Every group, account, item and entry in the files, with what is wrong with it. Opens on the problems when there are any. */
export function BookImportRows({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const counts = view.analysis?.counts;
  const kinds = ROW_KINDS_OF[view.purpose];
  const firstBad = kinds.find((k) => (counts?.[k]?.errors ?? 0) > 0);
  const [kind, setKind] = useState<ImportRowKind>(firstBad ?? (view.purpose === 'books' ? 'account' : (kinds.find((k) => (counts?.[k]?.total ?? 0) > 0) ?? kinds[0]!)));
  const [show, setShow] = useState<Show>(firstBad ? 'errors' : 'all');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const query = useBookImportRows(view.id, view.version, { kind, show, page, pageSize, ...(debounced ? { search: debounced } : {}) });
  const rows = query.data?.data ?? [];

  return (
    <SectionCard title={t('bookImport:rows.title')} bodyClassName="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          aria-label={t('bookImport:rows.kindLabel')}
          value={kind}
          onValueChange={(next) => {
            setKind(next as ImportRowKind);
            setPage(1);
          }}
          options={kinds.map((k) => ({ value: k, label: `${t(`bookImport:kind.${kindName(view.purpose, k)}`)} (${formatCount(counts?.[k]?.total ?? 0)})` }))}
        />
        <SegmentedControl
          aria-label={t('bookImport:rows.show')}
          value={show}
          onValueChange={(next) => {
            setShow(next as Show);
            setPage(1);
          }}
          options={SHOW.map((s) => ({ value: s, label: t(`bookImport:rows.${s}`) }))}
        />
        <SearchInput
          value={search}
          aria-label={t('bookImport:rows.search')}
          placeholder={t('bookImport:rows.search')}
          className="w-full sm:w-64"
          onChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
        />
      </div>
      {query.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('bookImport:rows.what')} />
      ) : rows.length === 0 ? (
        <EmptyState variant="search" title={t('bookImport:rows.empty')} description={t('bookImport:rows.emptyHint')} />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <Row key={row.id} row={row} />
            ))}
          </ul>
          <Pagination
            page={page}
            pageSize={pageSize}
            total={query.data?.total ?? 0}
            totalPages={query.data?.totalPages ?? 1}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}
    </SectionCard>
  );
}
