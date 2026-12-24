import { Briefcase, CheckCircle2, Clock, MessageSquareWarning, RefreshCw, Send, Signature } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { SIGN_OFF_FILTER_KEYS, SignOffTable, signOffQueryOf } from './SignOffTable.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { PRACTICE_SIGN_OFFS_PATH, useFirmSignOffs } from '../../entities/sign-off/index.js';
import { AskSignOffDialog } from '../../features/ask-sign-off/index.js';
import type { AskSignOffStart } from '../../features/ask-sign-off/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, PageContainer, PageHeader, StatCard } from '../../shared/ui/index.js';
import type { StatCardTone } from '../../shared/ui/index.js';

const TILES: { status: 'waiting' | 'changes_asked' | 'outdated' | 'approved'; icon: typeof Clock; tone: StatCardTone }[] = [
  { status: 'waiting', icon: Clock, tone: 'info' },
  { status: 'changes_asked', icon: MessageSquareWarning, tone: 'warning' },
  { status: 'outdated', icon: RefreshCw, tone: 'danger' },
  { status: 'approved', icon: CheckCircle2, tone: 'success' },
];

/** `/practice/sign-offs`: figures sent to all customers for approval, and how each one stands. */
export function PracticeSignOffsPage() {
  const { t } = useAppTranslation(['signOff', 'practice']);
  const firmId = useFirmId();
  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('practice:clients.noFirm.title')} description={t('practice:clients.noFirm.body')} />
      </div>
    );
  }
  return <FirmSignOffs firmId={firmId} />;
}

function FirmSignOffs({ firmId }: { firmId: string }) {
  const { t } = useAppTranslation('signOff');
  const navigate = useNavigate();
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: SIGN_OFF_FILTER_KEYS, defaultPageSize: 25 });
  const query = signOffQueryOf(params);
  const list = useFirmSignOffs(firmId, { ...query, ...(params.search ? { search: params.search } : {}) });
  const [asking, setAsking] = useState<AskSignOffStart | null>(null);
  const askButton = list.data?.can.ask ? (
    <Button type="button" onClick={() => setAsking({ company: null })}>
      <Send aria-hidden="true" className="h-4 w-4" />
      {t('ask.open')}
    </Button>
  ) : undefined;
  const open = (s: { id: string; company: { id: string } }) => void navigate(`${PRACTICE_SIGN_OFFS_PATH}/${s.company.id}/${s.id}`);
  return (
    <PageContainer width="wide">
      <PageHeader icon={Signature} title={t('title')} description={t('description.accountant')} primaryAction={askButton} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {TILES.map((tile) => (
          <StatCard
            key={tile.status}
            tone={tile.tone}
            icon={tile.icon}
            label={t(`status.${tile.status}`)}
            description={t(`tile.${tile.status}`)}
            value={list.data?.counts[tile.status] ?? '—'}
            loading={list.isPending}
            onClick={() => params.setFilter('status', tile.status === query.status ? null : tile.status)}
            className={tile.status === query.status ? 'ring-2 ring-primary' : ''}
          />
        ))}
      </div>
      <SignOffTable
        params={params}
        data={list.data}
        loading={list.isPending}
        error={list.isError && !list.data ? <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('what')} /> : undefined}
        ofFirm
        emptyHint={t('emptyHint.accountant')}
        emptyAction={askButton}
        onOpen={open}
      />
      <AskSignOffDialog start={asking} firmId={firmId} onClose={() => setAsking(null)} onSent={open} />
    </PageContainer>
  );
}
