import { useQuery } from '@tanstack/react-query';
import { Cable } from 'lucide-react';

import { GstCompanyForm } from './gst-connection/GstCompanyForm.js';
import { GstConnectionStart } from './gst-connection/GstConnectionStart.js';
import { GST_CONNECTION_KEY } from './gst-connection/keys.js';
import { getGstConnection } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { LoadFailed } from '../../widgets/customer-tables/index.js';
import { PlatformOnly } from '../customers/PlatformOnly.js';

/** `/gst-connection` (T-7101): which GST company passes e-invoices and e-way bills on, its key, and on or off. */
export function GstConnectionPage() {
  const { t } = useAppTranslation('gstConnection');
  return (
    <PlatformOnly permission="settings.view" icon={Cable} title={t('title')}>
      <PageContainer width="wide">
        <PageHeader icon={Cable} title={t('title')} description={t('description')} />
        <Body />
      </PageContainer>
    </PlatformOnly>
  );
}

/** Below the access check, so a person without the right never sends the request. */
function Body() {
  const settings = useQuery({ queryKey: GST_CONNECTION_KEY, queryFn: ({ signal }) => getGstConnection(signal), retry: false });
  if (settings.isError) return <LoadFailed query={settings} />;
  if (!settings.data) return <Skeleton className="h-96 w-full" />;
  return (
    <>
      <GstConnectionStart settings={settings.data} />
      <GstCompanyForm key={settings.data.version} settings={settings.data} />
    </>
  );
}
