import { BadgeIndianRupee } from 'lucide-react';
import { Link } from 'react-router-dom';

import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, EmptyState } from '../../../shared/ui/index.js';

/** Shown instead of a working when the company has no GSTIN or state yet. */
export function GstNotRegistered() {
  const { t } = useGstTranslation();
  const canEditCompany = usePermission('company.edit');
  return (
    <EmptyState
      icon={BadgeIndianRupee}
      title={t('gst:notRegistered.title')}
      description={canEditCompany ? t('gst:notRegistered.description') : t('gst:notRegistered.noPermission')}
      action={
        canEditCompany ? (
          <Button asChild>
            <Link to="/settings/company">{t('gst:notRegistered.action')}</Link>
          </Button>
        ) : undefined
      }
    />
  );
}
