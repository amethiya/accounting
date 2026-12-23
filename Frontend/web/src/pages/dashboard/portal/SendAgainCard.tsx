import type { PortalUploadKind } from '@books/shared';
import { RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';

import { PAPERS_PATH, PaperKindIcon, usePapers } from '../../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMonth } from '../../../shared/lib/dates.js';
import { Button, SectionCard } from '../../../shared/ui/index.js';

const SHOWN = 4;

/** What the accountant could not use, with the reason. Nothing is shown when there is nothing to send again. */
export function SendAgainCard({ onSend }: { onSend: (kind: PortalUploadKind, period: string) => void }) {
  const { t, i18n } = useAppTranslation('portal');
  const papers = usePapers({ status: 'resend', pageSize: SHOWN });
  const data = papers.data;
  if (!data || data.total === 0) return null;
  return (
    <SectionCard
      className="border-warning"
      title={t('home.again', { count: data.total })}
      description={t('home.againHint')}
      actions={
        data.total > SHOWN ? (
          <Button asChild size="sm" variant="outline">
            <Link to={`${PAPERS_PATH}?show=resend`}>{t('home.seeAll')}</Link>
          </Button>
        ) : undefined
      }
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-border">
        {data.data.map((paper) => (
          <li key={paper.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <PaperKindIcon kind={paper.kind} className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="break-all text-sm font-medium text-text">{paper.fileName}</p>
                <p className="text-sm text-text">{paper.statusReason}</p>
                <p className="text-xs text-text-muted">
                  {t(`kind.${paper.kind}`)}
                  {' · '}
                  {formatMonth(paper.period, i18n.language)}
                </p>
              </div>
            </div>
            <Button type="button" size="sm" className="self-start sm:self-auto" onClick={() => onSend(paper.kind, paper.period)}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              {t('home.sendAgain')}
            </Button>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
