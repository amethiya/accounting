import type { PortalUploadKind } from '@books/shared';
import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { MONTHS_PATH, useMonths, usePapersCompanyId } from '../../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMonth, todayIso } from '../../../shared/lib/dates.js';
import { Button } from '../../../shared/ui/index.js';
import { MonthCard } from '../../../widgets/month-card/index.js';

/**
 * What is due now: the oldest month that is not complete. The month still running is left for later, so an empty home on
 * the 3rd does not look like work undone. Nothing is shown when the accountant asks for no monthly list.
 */
export function MonthsDueCard({ onSend }: { onSend: (kind: PortalUploadKind, period: string) => void }) {
  const { t, i18n } = useAppTranslation('portal');
  const companyId = usePapersCompanyId();
  const { data } = useMonths(companyId);
  if (!data?.on) return null;
  const ended = data.months.filter((m) => m.period < todayIso().slice(0, 7));
  const open = ended.filter((m) => m.state !== 'complete');
  const next = open.at(-1);
  const all = (
    <Button asChild size="sm" variant="outline">
      <Link to={MONTHS_PATH}>{t(open.length > 1 ? 'months.more' : 'months.all', { count: open.length - 1 })}</Link>
    </Button>
  );
  if (!next) {
    const last = ended[0];
    return last ? (
      <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success bg-success-subtle px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-medium text-text">
          <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-success" />
          {t('months.allIn', { month: formatMonth(last.period, i18n.language) })}
        </p>
        {all}
      </div>
    ) : null;
  }
  return (
    <section aria-label={t('months.due')} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-text">{t('months.due')}</h2>
        {all}
      </div>
      <MonthCard companyId={companyId} month={next} can={data.can} onSend={onSend} />
    </section>
  );
}
