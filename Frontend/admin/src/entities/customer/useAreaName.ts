import type { UsageArea } from '@books/shared';

import { useAppTranslation } from '../../shared/i18n/index.js';

/** The words people see in the menu for a part of the app. */
export function useAreaName(): (area: UsageArea) => string {
  const { t } = useAppTranslation('customers');
  return (area) => t(`areas.${area}`);
}
