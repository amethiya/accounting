import { Link, useParams } from 'react-router-dom';

import { PRACTICE_MONTHS_PATH, PRACTICE_PAPERS_PATH } from '../../entities/customer-paper/index.js';
import { useCompanyName } from '../../features/switch-acting-context/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Breadcrumbs, Button, EmptyState } from '../../shared/ui/index.js';
import { CrumbLink } from '../../widgets/app-shell/index.js';
import { CompanyMonths } from '../../widgets/month-card/index.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** `/practice/papers/months/:companyId`: the months of one customer, without leaving the firm. */
export function PracticeCustomerMonthsPage() {
  const { t } = useAppTranslation('portal');
  const { companyId = '' } = useParams();
  const known = UUID.test(companyId);
  const name = useCompanyName(known ? companyId : null).data ?? '';
  if (!known) return <EmptyState title={t('months.notFound')} action={<Button asChild><Link to={PRACTICE_MONTHS_PATH}>{t('tab.months')}</Link></Button>} />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Breadcrumbs linkComponent={CrumbLink} items={[{ label: t('tab.months'), to: PRACTICE_MONTHS_PATH }, { label: name }]} />
          <h2 className="mt-1 break-words text-lg font-semibold text-text">{name}</h2>
        </div>
        <Button asChild variant="outline">
          <Link to={`${PRACTICE_PAPERS_PATH}?customer=${companyId}&show=all`}>{t('months.openPapers')}</Link>
        </Button>
      </div>
      <CompanyMonths companyId={companyId} />
    </>
  );
}
