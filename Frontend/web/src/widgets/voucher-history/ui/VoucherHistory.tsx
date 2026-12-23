import type { VoucherVersionView } from '@books/shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { diffSnapshots, useVoucherHistory } from '../../../entities/voucher/index.js';
import type { HeaderChange, LineChange } from '../../../entities/voucher/index.js';
import { enumLabel, useAccountingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { REPORT_TABLE, REPORT_TH, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { ApiErrorState, Button, EmptyState, Skeleton, StatusChip, cn } from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

// posted and voided follow the voucher tones (design system section 7); an edit is informational, a reversal needs attention.
const EVENT_TONE: Record<VoucherVersionView['event'], StatusChipTone> = {
  posted: statusTone('voucher', 'posted'),
  edited: 'info',
  voided: statusTone('voucher', 'voided'),
  reversed: 'warning',
};

const LINK_CLASS =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The history of a voucher as a timeline with, for the selected entry, exactly what changed (T-0805 D8). */
export function VoucherHistory({ voucherId, stacked = false }: { voucherId: string; /** One column (timeline above the change detail): for the narrow right column of the voucher page. */ stacked?: boolean }) {
  const { t } = useAccountingTranslation();
  const history = useVoucherHistory(voucherId);
  const [picked, setPicked] = useState<number | null>(null);

  const versions = useMemo(() => [...(history.data ?? [])].sort((a, b) => a.version - b.version), [history.data]);
  const selected = versions.find((v) => v.version === picked) ?? versions[versions.length - 1];
  const previous = selected ? (versions[versions.indexOf(selected) - 1] ?? null) : null;
  const diff = useMemo(
    () => (selected ? diffSnapshots(previous?.snapshot ?? null, selected.snapshot) : null),
    [selected, previous],
  );

  if (history.error) {
    return <ApiErrorState error={history.error} onRetry={() => void history.refetch()} what={t('accounting:history.what')} />;
  }
  if (history.isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (versions.length === 0 || !selected || !diff) {
    return <EmptyState title={t('accounting:history.empty')} />;
  }

  return (
    <div className={cn('grid animate-in gap-5 duration-base fade-in', !stacked && 'md:grid-cols-[18rem_1fr]')}>
      <ol aria-label={t('accounting:history.timeline')} className="relative flex flex-col gap-3 pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-border">
        {[...versions].reverse().map((v) => {
          const active = v.version === selected.version;
          return (
            <li key={v.version} className="relative">
              <span
                aria-hidden="true"
                className={cn(
                  'absolute -left-5 top-3.5 h-[11px] w-[11px] rounded-full border-2 bg-surface',
                  active ? 'border-primary bg-primary' : 'border-border-strong',
                )}
              />
              <button
                type="button"
                onClick={() => setPicked(v.version)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex w-full flex-col gap-1 rounded-md border px-3 py-2 text-left text-sm transition-colors duration-fast',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'border-primary bg-primary-subtle' : 'border-border bg-surface hover:bg-surface-muted',
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <StatusChip tone={EVENT_TONE[v.event]}>{enumLabel(t, 'voucherEvent', v.event)}</StatusChip>
                  <span className="text-xs tabular-nums text-text-muted">{t('accounting:history.version', { n: v.version })}</span>
                </span>
                <span className="text-text">{v.actor.fullName}</span>
                <span className="text-xs tabular-nums text-text-muted">{formatDateTime(v.at)}</span>
                {v.reason ? <span className="text-xs text-text-muted">{v.reason}</span> : null}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="flex min-w-0 flex-col gap-4" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusChip tone={EVENT_TONE[selected.event]}>{enumLabel(t, 'voucherEvent', selected.event)}</StatusChip>
          <span className="text-text-muted">
            {t('accounting:history.by', { name: selected.actor.fullName, when: formatDateTime(selected.at) })}
          </span>
        </div>
        {selected.reason ? (
          <p className="text-sm">
            <span className="font-medium">{t('accounting:history.reason')}</span> {selected.reason}
          </p>
        ) : null}
        <ReversalLinks version={selected} />
        {previous === null ? <p className="text-sm text-text-muted">{t('accounting:history.first')}</p> : null}
        {previous !== null && diff.empty ? <p className="text-sm text-text-muted">{t('accounting:history.noChange')}</p> : null}
        {diff.header.length > 0 ? <HeaderChanges changes={diff.header} /> : null}
        <LineChanges changes={diff.lines} first={previous === null} />
      </div>
    </div>
  );
}

function ReversalLinks({ version }: { version: VoucherVersionView }) {
  const { t } = useAccountingTranslation();
  if (!version.reversedByVoucherId && !version.reversesVoucherId) return null;
  return (
    <p className="flex flex-wrap gap-x-4 text-sm">
      {version.reversedByVoucherId ? (
        <Link className={LINK_CLASS} to={`/accounting/vouchers/${version.reversedByVoucherId}`}>
          {t('accounting:viewer.reversedBy')}
        </Link>
      ) : null}
      {version.reversesVoucherId ? (
        <Link className={LINK_CLASS} to={`/accounting/vouchers/${version.reversesVoucherId}`}>
          {t('accounting:viewer.reverses')}
        </Link>
      ) : null}
    </p>
  );
}

function HeaderChanges({ changes }: { changes: HeaderChange[] }) {
  const { t } = useAccountingTranslation();
  const show = (field: HeaderChange['field'], value: string | null) =>
    value === null || value === '' ? '—' : field === 'date' || field === 'referenceDate' ? formatDate(value) : value;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className={REPORT_TABLE}>
        <caption className="sr-only">{t('accounting:history.headerChanges')}</caption>
        <thead className={REPORT_THEAD}>
          <tr>
            <th scope="col" className={`${REPORT_TH} text-left`}>
              {t('accounting:history.col.field')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-left`}>
              {t('accounting:history.col.before')}
            </th>
            <th scope="col" className={`${REPORT_TH} text-left`}>
              {t('accounting:history.col.after')}
            </th>
          </tr>
        </thead>
        <tbody>
          {changes.map((c) => (
            <tr key={c.field} className="border-t border-border">
              <th scope="row" className="px-3 py-2.5 text-left text-sm font-medium text-text">
                {t(`accounting:history.field.${c.field}`)}
              </th>
              <td className="px-3 py-2 text-danger line-through decoration-1">{show(c.field, c.before)}</td>
              <td className="px-3 py-2 text-success">{show(c.field, c.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Line = Extract<LineChange, { kind: 'added' }>['line'];

function amountOf(line: Line, side: 'debit' | 'credit'): string {
  return isPositiveMoney(line[side]) ? formatMoney(line[side]) : '—';
}

function LineChanges({ changes, first }: { changes: LineChange[]; first: boolean }) {
  const { t } = useAccountingTranslation();
  const [showSame, setShowSame] = useState(false);
  const unchanged = changes.filter((c) => c.kind === 'unchanged').length;
  // The first version shows every line (they are all new); later ones show only what changed.
  const visible = changes.filter((c) => first || showSame || c.kind !== 'unchanged');
  if (visible.length === 0 && unchanged === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {visible.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className={REPORT_TABLE}>
            <caption className="sr-only">{t('accounting:history.lineChanges')}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:entry.grid.ledger')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-right`}>
                  {enumLabel(t, 'drCr', 'dr')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-right`}>
                  {enumLabel(t, 'drCr', 'cr')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:entry.grid.narration')}
                </th>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('accounting:history.col.change')}
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((change, i) => (
                <ChangeRow key={i} change={change} first={first} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {!first && unchanged > 0 ? (
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setShowSame((v) => !v)}>
          {showSame ? t('accounting:history.hideUnchanged') : t('accounting:history.showUnchanged', { count: unchanged })}
        </Button>
      ) : null}
    </div>
  );
}

function ChangeRow({ change, first }: { change: LineChange; first: boolean }) {
  const { t } = useAccountingTranslation();
  if (change.kind === 'changed') {
    const { before, after, fields } = change;
    const cell = (side: 'debit' | 'credit') =>
      fields.includes(side) ? (
        <span className="inline-flex flex-wrap items-center justify-end gap-1">
          <span className="text-danger line-through decoration-1">{amountOf(before, side)}</span>
          <span aria-hidden="true">→</span>
          <span className="font-medium text-success">{amountOf(after, side)}</span>
        </span>
      ) : (
        amountOf(after, side)
      );
    const debitCell = cell('debit');
    const creditCell = cell('credit');
    return (
      <tr className="border-t border-border bg-warning-subtle">
        <td className="px-3 py-2">{after.ledgerName}</td>
        <td className="px-3 py-2 text-right tabular-nums">{debitCell}</td>
        <td className="px-3 py-2 text-right tabular-nums">{creditCell}</td>
        <td className="px-3 py-2">
          {fields.includes('narration') ? (
            <span>
              <span className="text-danger line-through decoration-1">{before.narration || '—'}</span>
              <span aria-hidden="true"> → </span>
              <span className="text-success">{after.narration || '—'}</span>
            </span>
          ) : (
            after.narration || '—'
          )}
        </td>
        <td className="px-3 py-2">
          <StatusChip tone="warning">{t('accounting:history.kind.changed')}</StatusChip>
        </td>
      </tr>
    );
  }
  const line = change.line;
  const removed = change.kind === 'removed';
  const strike = removed ? 'line-through decoration-1' : '';
  const debitText = amountOf(line, 'debit');
  const creditText = amountOf(line, 'credit');
  const tone = removed ? 'bg-danger-subtle' : change.kind === 'added' && !first ? 'bg-success-subtle' : change.kind === 'unchanged' ? 'text-text-muted' : '';
  return (
    <tr className={cn('border-t border-border', tone)}>
      <td className={cn('px-3 py-2', strike)}>{line.ledgerName}</td>
      <td className={cn('px-3 py-2 text-right tabular-nums', strike)}>{debitText}</td>
      <td className={cn('px-3 py-2 text-right tabular-nums', strike)}>{creditText}</td>
      <td className="px-3 py-2">{line.narration || '—'}</td>
      <td className="px-3 py-2">
        {change.kind === 'added' && !first ? <StatusChip tone="success">{t('accounting:history.kind.added')}</StatusChip> : null}
        {removed ? <StatusChip tone="danger">{t('accounting:history.kind.removed')}</StatusChip> : null}
      </td>
    </tr>
  );
}
