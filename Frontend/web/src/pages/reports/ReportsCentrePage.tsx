import { BarChart3 } from 'lucide-react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageHeader } from '../../shared/ui/index.js';
import { ReportsCentre } from '../../widgets/reports-centre/index.js';

/** `/reports` (T-1721 D1): the reports centre. The route is gated by `reports.view`; the catalogue decides which cards appear. */
export function ReportsCentrePage() {
  const { t } = useAppTranslation('reports');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={BarChart3} title={t('centre.title')} description={t('centre.description')} />
      <ReportsCentre />
    </div>
  );
}
