import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';

import { AiCompanyForm } from './ai/AiCompanyForm.js';
import { AiStart } from './ai/AiStart.js';
import { AiUsage } from './ai/AiUsage.js';
import { AI_SETTINGS_KEY } from './ai/keys.js';
import { getAiSettings } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { PageContainer, PageHeader, Skeleton } from '../../shared/ui/index.js';
import { LoadFailed } from '../../widgets/customer-tables/index.js';
import { PlatformOnly } from '../customers/PlatformOnly.js';

/** `/ai` (M57): which AI company helps, its key, on or off, the limits, and what it cost this month. */
export function AiPage() {
  const { t } = useAppTranslation('ai');
  return (
    <PlatformOnly permission="settings.view" icon={Sparkles} title={t('title')}>
      <PageContainer width="wide">
        <PageHeader icon={Sparkles} title={t('title')} description={t('description')} />
        <Body />
      </PageContainer>
    </PlatformOnly>
  );
}

/** Below the access check, so a person without the right never sends the request. */
function Body() {
  const settings = useQuery({ queryKey: AI_SETTINGS_KEY, queryFn: ({ signal }) => getAiSettings(signal), retry: false });
  if (settings.isError) return <LoadFailed query={settings} />;
  if (!settings.data) return <Skeleton className="h-96 w-full" />;
  return (
    <>
      <AiStart settings={settings.data} />
      <AiCompanyForm key={settings.data.version} settings={settings.data} />
      <AiUsage />
    </>
  );
}
