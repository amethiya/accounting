import { Signature } from 'lucide-react';
import { Link } from 'react-router-dom';

import { usePapersCompanyId } from '../../../entities/customer-paper/index.js';
import { SIGN_OFFS_PATH, useSignOffLabel, useSignOffs } from '../../../entities/sign-off/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Button, SectionCard } from '../../../shared/ui/index.js';

/** Figures the accountant sent that wait for a yes. Nothing is shown when none do. */
export function SignOffWaitingCard() {
  const { t } = useAppTranslation('signOff');
  const labelOf = useSignOffLabel();
  const { data } = useSignOffs(usePapersCompanyId(), { status: 'waiting', pageSize: 5 }, usePermission('portal.edit'));
  if (!data || data.total === 0) return null;
  return (
    <SectionCard className="border-primary" title={t('home.title', { count: data.total })} description={t('home.description')} bodyClassName="p-0">
      <ul className="divide-y divide-border">
        {data.data.map((s) => (
          <li key={s.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <Signature aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-text">{labelOf(s)}</p>
                <p className="text-sm text-text-muted">{s.dueOn ? t('answerBy', { date: formatDate(s.dueOn) }) : t('from', { firm: s.firmName })}</p>
              </div>
            </div>
            <Button asChild size="sm" className="self-start sm:self-auto">
              <Link to={`${SIGN_OFFS_PATH}/${s.id}`}>{t('home.open')}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
