import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { useRequestsTranslation } from '../../shared/i18n/index.js';
import { EmptyState, PageContainer } from '../../shared/ui/index.js';
import { ClientRequestDetail } from '../../widgets/client-request-detail/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function BackLink() {
  const { t } = useRequestsTranslation();
  return (
    <Link to="/requests" className={`${BACK_CLASS} max-md:hidden`}>
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t('requests:page.back')}
    </Link>
  );
}

/** `/requests/:id` (T-1811 D4): one request and its conversation. */
export function RequestPage() {
  const { id } = useParams();
  const { t } = useRequestsTranslation();
  if (!id || !UUID.test(id)) {
    return (
      <PageContainer width="default">
        <EmptyState title={t('requests:page.notFound')} action={<BackLink />} />
      </PageContainer>
    );
  }
  return (
    <PageContainer width="default">
      <ClientRequestDetail requestId={id} breadcrumbs={<BackLink />} />
    </PageContainer>
  );
}
