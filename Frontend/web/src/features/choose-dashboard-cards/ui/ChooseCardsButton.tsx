import type { DashboardName } from '@books/shared';
import { LayoutDashboard } from 'lucide-react';
import { useState } from 'react';

import { ChooseCardsSheet } from './ChooseCardsSheet.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

/** Opens the panel where a person picks the cards of a dashboard and their order. */
export function ChooseCardsButton({ dashboard }: { dashboard: DashboardName }) {
  const { t } = useAppTranslation('dashboard');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <LayoutDashboard aria-hidden="true" className="h-4 w-4" />
        {t('charts.choose.open')}
      </Button>
      {open ? <ChooseCardsSheet dashboard={dashboard} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
