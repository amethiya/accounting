import type { PortalUploadKind } from '@books/shared';
import { CalendarCheck2 } from 'lucide-react';
import { useState } from 'react';

import { useMonths, usePapersCompanyId } from '../../entities/customer-paper/index.js';
import { SendPapersDialog } from '../../features/send-papers/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader } from '../../shared/ui/index.js';
import { CompanyMonths } from '../../widgets/month-card/index.js';

/** `/papers/months`: what the accountant needs every month, and what is still missing. */
export function MonthsPage() {
  const { t } = useAppTranslation('portal');
  const companyId = usePapersCompanyId();
  const { data } = useMonths(companyId);
  const [sending, setSending] = useState<{ kind: PortalUploadKind; period: string } | null>(null);
  return (
    <PageContainer width="wide">
      <PageHeader icon={CalendarCheck2} title={t('months.title')} description={data?.accountant ? t('months.description', { accountant: data.accountant }) : t('months.descriptionPlain')} />
      <CompanyMonths companyId={companyId} onSend={data?.can.mark ? (kind, period) => setSending({ kind, period }) : undefined} />
      <SendPapersDialog open={sending !== null} onOpenChange={(open) => !open && setSending(null)} kind={sending?.kind} period={sending?.period} accountant={data?.accountant ?? null} />
    </PageContainer>
  );
}
