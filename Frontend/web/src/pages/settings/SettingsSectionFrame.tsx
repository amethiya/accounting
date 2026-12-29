import type { SettingsView } from '@books/shared';
import type { ReactNode } from 'react';

import { useCompanySettings } from '../../entities/company-settings/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useSettingsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, CardSkeleton, PageHeader } from '../../shared/ui/index.js';

export interface SettingsSectionFrameProps {
  title: string;
  description: string;
  children: (settings: SettingsView, canEdit: boolean) => ReactNode;
}

/** Heading, loading and error states shared by the settings pages that read `GET /settings`. */
export function SettingsSectionFrame({ title, description, children }: SettingsSectionFrameProps) {
  const { t } = useSettingsTranslation();
  const query = useCompanySettings();
  const canEdit = usePermission('settings.edit');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} />
      {query.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <CardSkeleton className="h-40" />
        </div>
      ) : query.isError ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('settings:what')} />
      ) : (
        <div>{children(query.data, canEdit)}</div>
      )}
    </div>
  );
}
