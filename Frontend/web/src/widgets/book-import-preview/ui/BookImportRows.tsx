import { IMPORT_ROW_KINDS } from '@books/shared';
import type { BookImportRowView, BookImportView, ImportIssue, ImportRowKind } from '@books/shared';
import { useState } from 'react';

import { useBookImportRows } from '../../../entities/book-import/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import type { BookImportT } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { formatDrCr, formatMoney } from '../../../shared/lib/money.js';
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

function issueText(t: BookImportT, issue: ImportIssue): string {
  const params = Object.fromEntries(Object.entries(issue.params ?? {}).map(([k, v]) => [k, isIsoDate(v) ? formatDate(v) : k === 'difference' ? formatMoney(v) : v]));
  return (t as unknown as (key: string, options: object) => string)(`bookImport:issue.${issue.code}`, params);
}

function Row({ row }: { row: BookImportRowView }) {
  const { t } = useBookImportTranslation();
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-text">{row.title}</p>
          <p className="text-xs text-text-muted">{[row.date ? formatDate(row.date) : '', row.detail].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex items-center gap-3">
          {row.amount !== null ? <span className="text-sm tabular-nums text-text">{row.side ? formatDrCr(row.amount, row.side) : formatMoney(row.amount)}</span> : null}
          <StatusChip tone={row.action === 'create' ? 'success' : 'neutral'} dot={false}>
            {t(`bookImport:rows.action.${row.action}`)}
          </StatusChip>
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
    </li>
  );
}

/** Every group, account, item and entry in the files, with what is wrong with it. Opens on the problems when there are any. */
export function BookImportRows({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const counts = view.analysis?.counts;
  const firstBad = IMPORT_ROW_KINDS.find((k) => (counts?.[k].errors ?? 0) > 0);
  const [kind, setKind] = useState<ImportRowKind>(firstBad ?? 'account');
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
          options={IMPORT_ROW_KINDS.map((k) => ({ value: k, label: `${t(`bookImport:kind.${k}`)} (${formatCount(counts?.[k].total ?? 0)})` }))}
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
