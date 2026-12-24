import { CircleSlash, Compass } from 'lucide-react';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { EmptyState } from '../../../shared/ui/index.js';
import { useMyScopes } from '../model/queries.js';

export interface NothingOpenProps {
  title: string;
  description: string;
  action?: ReactNode;
}

/**
 * Shown when no company or firm is open. Normally it asks the person to choose one; someone whose accounting firm was
 * stopped by the platform has nothing to choose, so it says that instead.
 */
export function NothingOpen({ title, description, action }: NothingOpenProps) {
  const { t } = useAppTranslation('common');
  const stopped = (useMyScopes().data ?? []).find((scope) => scope.stopped);
  if (stopped) return <EmptyState icon={CircleSlash} title={t('firmStopped.title', { firm: stopped.name })} description={t('firmStopped.description')} {...(action ? { action } : {})} />;
  return <EmptyState icon={Compass} title={title} description={description} {...(action ? { action } : {})} />;
}
