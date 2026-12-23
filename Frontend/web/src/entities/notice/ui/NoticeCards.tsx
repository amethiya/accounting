import type { NoticeSummary } from '@books/shared';
import { AlarmClock, CalendarClock, IndianRupee, MailWarning } from 'lucide-react';

import { useNoticesTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { StatCard } from '../../../shared/ui/index.js';

/** The four figures over a notice list. A count shows its notices when clicked. */
export function NoticeCards({ summary, loading, onShow }: { summary: NoticeSummary | undefined; loading: boolean; onShow: (show: 'open' | 'late' | 'soon') => void }) {
  const { t } = useNoticesTranslation();
  const s = summary;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard tone="info" icon={MailWarning} label={t('notices:summary.open')} value={String(s?.open ?? 0)} loading={loading} onClick={() => onShow('open')} />
      <StatCard tone="danger" icon={AlarmClock} label={t('notices:summary.late')} value={String(s?.late ?? 0)} loading={loading} onClick={() => onShow('late')} />
      <StatCard tone="warning" icon={CalendarClock} label={t('notices:summary.soon')} value={String(s?.soon ?? 0)} loading={loading} onClick={() => onShow('soon')} />
      <StatCard tone="primary" icon={IndianRupee} label={t('notices:summary.demand')} value={formatMoney(s?.demand ?? '0')} loading={loading} />
    </div>
  );
}
