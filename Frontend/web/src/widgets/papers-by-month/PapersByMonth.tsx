import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalSummaryView, PortalUploadKind } from '@books/shared';
import { Check, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import { MONTHS_PATH, PAPERS_PATH, PaperKindIcon } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { BREAKPOINTS, Button, SectionCard, useMediaQuery } from '../../shared/ui/index.js';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Six months against the kinds of paper: a tick with the number sent, or a plus where nothing has been sent yet. A gap is visible at a glance. */
export function PapersByMonth({ months, onSend }: { months: PortalSummaryView['months']; onSend?: ((kind: PortalUploadKind, period: string) => void) | undefined }) {
  const { t, i18n } = useAppTranslation('portal');
  const phone = !useMediaQuery(BREAKPOINTS.md);

  /** One kind of paper in one month: how many were sent, or a button to send the first. */
  const box = (kind: PortalUploadKind, period: string, count: number) => {
    const month = formatMonth(period, i18n.language);
    const name = t(`kind.${kind}`);
    return count > 0 ? (
        <Link
          to={`${PAPERS_PATH}?show=all&kind=${kind}&month=${period}`}
          aria-label={t('byMonth.sent', { count, kind: name, month })}
          className={`inline-flex h-9 min-w-14 items-center justify-center gap-1 rounded-md bg-success-subtle px-2 font-medium tabular-nums text-success hover:underline ${FOCUS}`}
        >
          <Check aria-hidden="true" className="h-4 w-4" />
          {count}
        </Link>
      ) : onSend ? (
        <button
          type="button"
          onClick={() => onSend(kind, period)}
          aria-label={t('byMonth.send', { kind: name, month })}
          className={`inline-flex h-9 min-w-14 items-center justify-center rounded-md border border-dashed border-border-strong text-text-muted hover:border-primary hover:text-primary ${FOCUS}`}
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : (
        <span className="text-text-subtle">
          <span aria-hidden="true">—</span>
          <span className="sr-only">{t('byMonth.none')}</span>
        </span>
      );
  };

  // Six columns do not fit a phone, and a table cut off at the edge hides the last kinds: there each month is a small list.
  if (phone) {
    return (
      <SectionCard title={t('byMonth.title')} description={t('byMonth.description')} bodyClassName="p-0">
        <ul>
          {months.map(({ period, kinds }) => (
            <li key={period} className="border-b border-border px-4 py-3 last:border-0">
              <p className="mb-2 text-sm font-medium text-text">{formatMonth(period, i18n.language)}</p>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {PORTAL_UPLOAD_KINDS.map((kind) => (
                  <li key={kind} className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-text-muted">
                      <PaperKindIcon kind={kind} />
                      {t(`kind.${kind}`)}
                    </span>
                    {box(kind, period, kinds[kind])}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title={t('byMonth.title')}
      description={t('byMonth.description')}
      actions={
        <Button asChild size="sm" variant="outline">
          <Link to={MONTHS_PATH}>{t('months.title')}</Link>
        </Button>
      }
      bodyClassName="overflow-x-auto p-0"
    >
      <table className="w-full min-w-[36rem] text-sm">
        <thead className="bg-header text-header-foreground">
          <tr className="text-left">
            <th scope="col" className="px-4 py-2 font-medium">
              {t('column.month')}
            </th>
            {PORTAL_UPLOAD_KINDS.map((kind) => (
              <th key={kind} scope="col" className="px-2 py-2 text-center font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <PaperKindIcon kind={kind} className="h-4 w-4 shrink-0" />
                  {t(`kind.${kind}`)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map(({ period, kinds }) => {
            const month = formatMonth(period, i18n.language);
            return (
              <tr key={period} className="border-b border-border last:border-0">
                <th scope="row" className="whitespace-nowrap px-4 py-1.5 text-left font-medium text-text">
                  {month}
                </th>
                {PORTAL_UPLOAD_KINDS.map((kind) => (
                  <td key={kind} className="px-2 py-1.5 text-center">
                    {box(kind, period, kinds[kind])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </SectionCard>
  );
}
