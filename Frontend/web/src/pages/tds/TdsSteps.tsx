import type { TdsSummaryView } from '@books/shared';
import { FileText, Landmark, ReceiptText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { useTdsTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { StatusChip } from '../../shared/ui/index.js';
import type { StatusChipTone } from '../../shared/ui/index.js';

function Step({ n, icon: Icon, title, value, hint, chip, tone }: { n: number; icon: LucideIcon; title: string; value: string; hint: string; chip: string; tone: StatusChipTone }) {
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-text">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
            <Icon aria-hidden="true" className="size-4" />
          </span>
          {n}. {title}
        </span>
        <StatusChip tone={tone}>{chip}</StatusChip>
      </div>
      <p className="text-2xl font-semibold tabular-nums text-text">{value}</p>
      <p className="text-xs text-text-muted">{hint}</p>
    </li>
  );
}

/** The quarter as three steps: record the tax, pay it, file the return. Each says what is left. */
export function TdsSteps({ summary: s }: { summary: TdsSummaryView }) {
  const { t } = useTdsTranslation();
  const overdue = s.months.some((m) => m.overdue);
  const next = s.months.find((m) => m.owed !== '0.00');
  const late = s.today > s.returnDueOn;
  return (
    <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Step
        n={1}
        icon={ReceiptText}
        title={t(`tds:steps.record.${s.kind}`)}
        value={formatMoney(s.pendingTax)}
        hint={t('tds:steps.recordHint', { count: s.pendingCount, done: formatMoney(s.tax) })}
        chip={s.pendingCount > 0 ? t('tds:steps.toDo', { count: s.pendingCount }) : t('tds:steps.done')}
        tone={s.pendingCount > 0 ? 'warning' : 'success'}
      />
      <Step
        n={2}
        icon={Landmark}
        title={t('tds:steps.pay')}
        value={formatMoney(s.owed)}
        hint={next ? t('tds:steps.payHint', { date: formatDate(next.dueOn) }) : t('tds:steps.payNone')}
        chip={overdue ? t('tds:steps.overdue') : next ? t('tds:steps.due') : t('tds:steps.done')}
        tone={overdue ? 'danger' : next ? 'warning' : 'success'}
      />
      <Step
        n={3}
        icon={FileText}
        title={t('tds:steps.file', { form: s.form })}
        value={formatDate(s.returnDueOn)}
        hint={t('tds:steps.fileHint')}
        chip={late ? t('tds:steps.pastDue') : t('tds:steps.upcoming')}
        tone={late ? 'neutral' : 'info'}
      />
    </ol>
  );
}

/** Tax month by month: a bar for what is paid out of what was recorded, and the date it is due. */
export function TdsMonths({ summary: s, language }: { summary: TdsSummaryView; language: string }) {
  const { t } = useTdsTranslation();
  const monthName = (m: string) => new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {s.months.map((m) => {
        // A bar width only; the amounts themselves are always shown from the server's strings.
        const share = m.tax === '0.00' ? 0 : Math.round((Number(m.deposited) / Number(m.tax)) * 100);
        const empty = m.tax === '0.00';
        return (
          <li key={m.month} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-text">{monthName(m.month)}</span>
              <StatusChip tone={empty ? 'neutral' : m.overdue ? 'danger' : m.owed === '0.00' ? 'success' : 'warning'}>
                {empty ? t('tds:months.none') : m.overdue ? t('tds:steps.overdue') : m.owed === '0.00' ? t('tds:months.paid') : t('tds:steps.due')}
              </StatusChip>
            </div>
            <div
              role="img"
              aria-label={t('tds:months.bar', { paid: formatMoney(m.deposited), total: formatMoney(m.tax) })}
              className="h-2 overflow-hidden rounded-full bg-surface-muted"
            >
              <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
            </div>
            <p className="text-sm tabular-nums text-text">{t('tds:months.bar', { paid: formatMoney(m.deposited), total: formatMoney(m.tax) })}</p>
            <p className="text-xs text-text-muted">
              {t('tds:months.dueOn', { date: formatDate(m.dueOn) })}
              {m.interestIfPaidToday !== '0.00' ? ` · ${t('tds:months.interest', { amount: formatMoney(m.interestIfPaidToday) })}` : ''}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
