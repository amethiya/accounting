import { Button } from '@books/ui';
import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../i18n/index.js';

/** A document that prints alone, without the menu and buttons around it (`app/styles/index.css`). One per page. */
export function PrintSheet({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  const { t } = useAppTranslation('common');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        {actions}
        <Button type="button" variant="secondary" onClick={() => window.print()}>
          <Printer aria-hidden="true" className="h-4 w-4" />
          {t('record.print')}
        </Button>
      </div>
      <div data-print-sheet="" className="rounded-lg border border-border bg-surface p-6">
        {children}
      </div>
    </div>
  );
}
