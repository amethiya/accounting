import { Settings2 } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { useGstSettings } from '../../entities/gst/index.js';
import { ClassifyZeroRatesCard } from '../../features/classify-zero-rates/index.js';
import { EditGstSettingsCards } from '../../features/edit-gst-settings/index.js';
import { MapUnitsToUqcCard } from '../../features/map-units-to-uqc/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, FadeIn, PageHeader, Skeleton } from '../../shared/ui/index.js';

/** GST settings (T-1911 D4): filing, input tax credit, 0 % classification, unit to UQC. Read-only without `gst.edit`. */
export function GstSettingsPage() {
  const { t } = useGstTranslation();
  const canEdit = usePermission('gst.edit');
  const settings = useGstSettings();
  const { hash } = useLocation();
  const ready = settings.isSuccess;

  // The readiness "Fix" links land on #zero-rates / #units; the cards load after the page, so scroll once settings are in.
  useEffect(() => {
    if (!hash || !ready) return undefined;
    const id = hash.slice(1);
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 300);
    return () => window.clearTimeout(timer);
  }, [hash, ready]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Settings2}
        title={t('gst:settings.title')}
        description={t('gst:settings.description')}
        secondaryActions={
          <Button asChild variant="outline">
            <Link to="/gst">{t('gst:settings.back')}</Link>
          </Button>
        }
      />
      {settings.isPending ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : settings.isError ? (
        <ApiErrorState error={settings.error} onRetry={() => void settings.refetch()} what={t('gst:settings.title')} />
      ) : (
        <FadeIn>
          <div className="flex max-w-4xl flex-col gap-6">
            <EditGstSettingsCards settings={settings.data} canEdit={canEdit} />
            <ClassifyZeroRatesCard canEdit={canEdit} />
            <MapUnitsToUqcCard canEdit={canEdit} />
          </div>
        </FadeIn>
      )}
    </div>
  );
}
