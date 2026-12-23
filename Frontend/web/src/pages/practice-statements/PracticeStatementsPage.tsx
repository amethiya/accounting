import { Briefcase, FileUp, Landmark } from 'lucide-react';
import { Link } from 'react-router-dom';

import { PRACTICE_OVERVIEW_PATH, usePracticeBankAccounts } from '../../entities/practice-client/index.js';
import { useFirmId } from '../../entities/review-queue/index.js';
import { ClientStatementsUpload } from '../../features/upload-client-statements/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, Can, EmptyState, PageContainer, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { PracticeStatementList } from '../../widgets/practice-statement-list/index.js';

/** `/practice/statements` (T-2622): upload bank statements of many clients at once, and see what became of each file. */
export function PracticeStatementsPage() {
  const { t } = useAppTranslation(['clientOverview', 'practice']);
  const firmId = useFirmId();
  if (firmId === null) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={Briefcase} title={t('practice:clients.noFirm.title')} description={t('practice:clients.noFirm.body')} />
      </div>
    );
  }
  return (
    <PageContainer width="wide">
      <PageHeader
        icon={FileUp}
        title={t('clientOverview:upload.pageTitle')}
        description={t('clientOverview:upload.pageDescription')}
        secondaryActions={
          <Button asChild variant="outline">
            <Link to={PRACTICE_OVERVIEW_PATH}>{t('clientOverview:upload.back')}</Link>
          </Button>
        }
      />
      <UploadSection firmId={firmId} />
      <Can permission="statement.view">
        <PracticeStatementList firmId={firmId} />
      </Can>
    </PageContainer>
  );
}

function UploadSection({ firmId }: { firmId: string }) {
  const { t } = useAppTranslation('clientOverview');
  const query = usePracticeBankAccounts(firmId);
  if (query.isPending) return <Skeleton className="h-48 w-full" />;
  if (!query.data) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('upload.what')} />;
  if (!query.data.clients.some((client) => client.accounts.length > 0)) {
    return <EmptyState icon={Landmark} title={t('upload.noneTitle')} description={t('upload.noneBody')} />;
  }
  return <ClientStatementsUpload firmId={firmId} clients={query.data.clients} />;
}
