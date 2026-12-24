import type { CompanyEntityType } from '@books/shared';

import { enumLabel, useCompanyTranslation } from '../../../shared/i18n/index.js';

/** The entity type in words (Q-ACC-07 A), or a dash when it is not set yet. */
export function EntityTypeLabel({ value }: { value: CompanyEntityType | null }) {
  const { t } = useCompanyTranslation();
  if (value === null) return <span className="text-text-muted">{t('company:notSet')}</span>;
  return <>{enumLabel(t, 'companyEntityType', value)}</>;
}
