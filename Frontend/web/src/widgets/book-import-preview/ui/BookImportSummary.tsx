import type { BookImportAnalysis, ImportNotice, ImportPurpose } from '@books/shared';

import { DocumentTotals, ShopMonths } from './PaperTotals.js';
import { ROW_KINDS_OF, kindName } from '../../../entities/book-import/index.js';
import { enumLabel, useBookImportTranslation } from '../../../shared/i18n/index.js';
import type { BookImportT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Alert, SectionCard, StatusChip } from '../../../shared/ui/index.js';

const DATE_PARAMS = new Set(['date', 'fileDate', 'from', 'to']);
const MONEY_PARAMS = new Set(['debit', 'credit', 'difference']);
/** Worth stopping for; the rest are for information. */
const LOUD: ReadonlySet<ImportNotice['code']> = new Set<ImportNotice['code']>(['OPENINGS_DIFFER', 'BOOKS_START_FIXED', 'BOOKS_START_WILL_CHANGE', 'COMPANY_NAME_DIFFERS', 'BOOKS_HAVE_ENTRIES', 'NO_ACCOUNTS_IN_FILE', 'SHOP_OTHER_GSTIN', 'SHOP_NUMBERS_MISSING', 'SHOP_GSTIN_MISSING', 'SHOP_CASHBACK_NOT_READ']);

function noticeText(t: BookImportT, notice: ImportNotice): string {
  const params = Object.fromEntries(
    Object.entries(notice.params ?? {}).map(([k, v]) => {
      if (k === 'count') return ['n', formatCount(Number(v))];
      if (MONEY_PARAMS.has(k)) return [k, formatMoney(v)];
      return [k, DATE_PARAMS.has(k) ? formatDate(v) : v];
    }),
  );
  return (t as unknown as (key: string, options: object) => string)(`bookImport:notice.${notice.code}`, params);
}

/** What the files hold, in numbers a person can compare with the old software. */
export function BookImportSummary({ purpose, analysis }: { purpose: ImportPurpose; analysis: BookImportAnalysis }) {
  const { t } = useBookImportTranslation();
  const books = purpose === 'books';
  const kinds = ROW_KINDS_OF[purpose];
  const totals = [
    { label: t('bookImport:preview.openingDebit'), value: analysis.openingDebit },
    { label: t('bookImport:preview.openingCredit'), value: analysis.openingCredit },
    { label: t('bookImport:preview.openingStock'), value: analysis.openingStock },
    { label: t('bookImport:preview.entryTotal'), value: analysis.entryTotal },
  ];
  return (
    <SectionCard
      title={t('bookImport:preview.title')}
      description={analysis.companyName ? t('bookImport:preview.fromCompany', { name: analysis.companyName }) : undefined}
      bodyClassName="flex flex-col gap-5"
    >
      {analysis.notices.map((n) => (
        <Alert key={n.code} tone={LOUD.has(n.code) ? 'warning' : 'info'} title={noticeText(t, n)} />
      ))}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kinds.map((kind) => {
          const c = analysis.counts[kind];
          if (!c) return null;
          return (
            <li key={kind} className="flex flex-col gap-1 rounded-lg border border-border p-3">
              <span className="text-sm text-text-muted">{t(`bookImport:kind.${kindName(purpose, kind)}`)}</span>
              <span className="text-2xl font-semibold tabular-nums text-text">{formatCount(c.total)}</span>
              <span className="text-xs tabular-nums text-text-muted">
                {t('bookImport:preview.new', { n: formatCount(c.create) })}
                {c.match > 0 ? `, ${t('bookImport:preview.existing', { n: formatCount(c.match) })}` : ''}
              </span>
              <span className="flex flex-wrap gap-1">
                {c.errors > 0 ? <StatusChip tone="danger">{t('bookImport:preview.problems', { count: c.errors })}</StatusChip> : null}
                {c.warnings > 0 ? <StatusChip tone="warning">{t('bookImport:preview.warnings', { count: c.warnings })}</StatusChip> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {analysis.documents ? <DocumentTotals documents={analysis.documents} /> : null}
      {analysis.shop ? <ShopMonths shop={analysis.shop} /> : null}
      {books ? (
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {totals.map((row) => (
          <div key={row.label} className="flex justify-between gap-4 border-b border-border py-1.5">
            <dt className="text-text-muted">{row.label}</dt>
            <dd className="font-medium tabular-nums text-text">{formatMoney(row.value)}</dd>
          </div>
        ))}
      </dl>
      ) : null}
      <div className="flex flex-col gap-1 text-sm text-text-muted">
        {analysis.openingDate ? <p>{t('bookImport:preview.openingAsOn', { date: formatDate(analysis.openingDate) })}</p> : null}
        {analysis.firstDate && analysis.lastDate ? <p>{t(books ? 'bookImport:preview.period' : 'bookImport:preview.periodPapers', { from: formatDate(analysis.firstDate), to: formatDate(analysis.lastDate) })}</p> : null}
        <p>{t(`bookImport:purpose.${purpose}.compare`)}</p>
      </div>
      {analysis.entriesByType.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-text">{t('bookImport:preview.byType')}</h4>
          <dl className="mt-1 grid gap-x-6 text-sm sm:grid-cols-2">
            {analysis.entriesByType.map((row) => (
              <div key={row.type} className="flex justify-between gap-4 border-b border-border py-1.5">
                <dt className="text-text">
                  {enumLabel(t, 'voucherType', row.type)} <span className="tabular-nums text-text-muted">({formatCount(row.count)})</span>
                </dt>
                <dd className="tabular-nums text-text">{formatMoney(row.total)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </SectionCard>
  );
}
