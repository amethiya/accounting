import { partnerStatus } from '@books/shared';
import type { PartnerStatus } from '@books/shared';
import { Building2 } from 'lucide-react';

import { PlatformOnly } from './PlatformOnly.js';
import { useListControls } from '../../shared/hooks/useListControls.js';
import { useUrlFilter } from '../../shared/hooks/useUrlFilter.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader, SegmentedControl } from '../../shared/ui/index.js';
import { BusinessTable } from '../../widgets/customer-tables/index.js';

const ANY = 'any';

/** `/businesses` (M46): every business on the platform and the accountant who keeps its books. */
export function BusinessesPage() {
  const { t } = useAppTranslation(['customers', 'partners']);
  const list = useListControls();
  const [firm, setFirm] = useUrlFilter('firm', ['none'] as const);
  const [status, setStatus] = useUrlFilter<PartnerStatus>('status', partnerStatus.options);
  return (
    <PlatformOnly permission="company.view" icon={Building2} title={t('customers:businesses.title')}>
      <PageContainer width="wide">
        <PageHeader icon={Building2} title={t('customers:businesses.title')} description={t('customers:businesses.description')} />
        <BusinessTable
          list={list}
          filters={{ firmId: firm, status }}
          toolbar={{
            toolbarStart: (
              <SegmentedControl
                aria-label={t('customers:businesses.firmFilter')}
                value={firm ?? ANY}
                onValueChange={(v) => {
                  setFirm(v === 'none' ? 'none' : undefined);
                  list.firstPage();
                }}
                options={[{ value: ANY, label: t('customers:all') }, { value: 'none', label: t('customers:businesses.onItsOwn') }]}
              />
            ),
            filters: {
              fields: [{ type: 'select', name: 'status', label: t('customers:businesses.status'), placeholder: t('customers:all'), options: partnerStatus.options.map((s) => ({ value: s, label: t(`partners:status.${s}`) })) }],
              values: { status },
              onApply: (values) => {
                setStatus(partnerStatus.options.find((s) => s === values.status));
                list.firstPage();
              },
            },
          }}
        />
      </PageContainer>
    </PlatformOnly>
  );
}
