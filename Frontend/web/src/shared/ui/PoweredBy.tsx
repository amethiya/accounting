import { cn } from '@books/ui';

import { useBrandMeta } from '../hooks/useTheme.js';
import { useAppTranslation } from '../i18n/index.js';

export interface PoweredByProps {
  className?: string;
}

/** "Powered by <platform>" — renders only when the active brand switches it on (Q-WL-05 A, T-2311 D7). */
export function PoweredBy({ className }: PoweredByProps) {
  const { poweredBy } = useBrandMeta();
  const { t } = useAppTranslation('brand');
  if (!poweredBy.visible || !poweredBy.platformName) return null;
  return <p className={cn('text-xs text-text-subtle', className)}>{t('poweredBy', { platformName: poweredBy.platformName })}</p>;
}
