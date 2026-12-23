import { Send, Signature } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { SIGN_OFF_FILTER_KEYS, SignOffTable, signOffQueryOf } from './SignOffTable.js';
import { usePapersCompanyId } from '../../entities/customer-paper/index.js';
import { SIGN_OFFS_PATH, useSignOffs } from '../../entities/sign-off/index.js';
import { AskSignOffDialog } from '../../features/ask-sign-off/index.js';
import type { AskSignOffStart } from '../../features/ask-sign-off/index.js';
import { useCompanyName } from '../../features/switch-acting-context/index.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, PageContainer, PageHeader } from '../../shared/ui/index.js';

/** `/sign-offs`: the figures one customer was asked to approve. The accountant, inside that customer, can send more. */
export function SignOffsPage() {
  const { t } = useAppTranslation('signOff');
  const navigate = useNavigate();
  const companyId = usePapersCompanyId();
  const name = useCompanyName(companyId).data ?? '';
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: SIGN_OFF_FILTER_KEYS, defaultPageSize: 25 });
  const list = useSignOffs(companyId, signOffQueryOf(params));
  const [asking, setAsking] = useState<AskSignOffStart | null>(null);
  const canAsk = list.data?.can.ask ?? false;
  const askButton = canAsk ? (
    <Button type="button" onClick={() => setAsking({ company: { id: companyId, name } })}>
      <Send aria-hidden="true" className="h-4 w-4" />
      {t('ask.open')}
    </Button>
  ) : undefined;
  return (
    <PageContainer width="wide">
      <PageHeader icon={Signature} title={t('title')} description={t(canAsk ? 'description.accountant' : 'description.customer')} primaryAction={askButton} />
      <SignOffTable
        params={params}
        data={list.data}
        loading={list.isPending}
        error={list.isError && !list.data ? <ApiErrorState error={list.error} onRetry={() => void list.refetch()} what={t('what')} /> : undefined}
        ofFirm={false}
        emptyHint={t(canAsk ? 'emptyHint.accountant' : 'emptyHint.customer')}
        emptyAction={askButton}
        onOpen={(s) => void navigate(`${SIGN_OFFS_PATH}/${s.id}`)}
      />
      <AskSignOffDialog start={asking} onClose={() => setAsking(null)} onSent={(s) => void navigate(`${SIGN_OFFS_PATH}/${s.id}`)} />
    </PageContainer>
  );
}
