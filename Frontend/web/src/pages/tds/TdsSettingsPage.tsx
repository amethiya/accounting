import { Settings2 } from 'lucide-react';

import { useTdsSettings } from '../../entities/tds/index.js';
import { EditTdsSettingsCard } from '../../features/edit-tds-settings/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useTdsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, CardSkeleton, PageHeader } from '../../shared/ui/index.js';

/** `/tds/settings` (T-4902): the TAN and the person responsible, as the quarterly return asks for them. */
export function TdsSettingsPage() {
  const { t } = useTdsTranslation();
  const canEdit = usePermission('tds.edit');
  const settings = useTdsSettings();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={Settings2} title={t('tds:settings.title')} description={t('tds:settings.description')} />
      {settings.isError ? (
        <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('tds:settings.title')} />
      ) : settings.data ? (
        <EditTdsSettingsCard key={settings.data.version} settings={settings.data} canEdit={canEdit} />
      ) : (
        <CardSkeleton className="h-72" />
      )}
    </div>
  );
}
