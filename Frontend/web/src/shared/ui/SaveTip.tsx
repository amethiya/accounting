import { Tooltip } from '@books/ui';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../i18n/index.js';

export interface SaveTipProps {
  /** What the button does to the entry. */
  action: 'draft' | 'submit' | 'post';
  children: ReactNode;
}

/** Says what happens after each of the save buttons of an entry screen, in the same words everywhere. */
export function SaveTip({ action, children }: SaveTipProps) {
  const { t } = useAppTranslation('common');
  return (
    <Tooltip title={t(`saveTip.${action}.title`)} content={t(`saveTip.${action}.body`)}>
      {children}
    </Tooltip>
  );
}
