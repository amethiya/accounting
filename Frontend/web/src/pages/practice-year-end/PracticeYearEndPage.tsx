import { CalendarCheck } from 'lucide-react';

import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState } from '../../shared/ui/index.js';
import { PracticeYearEndBoard } from '../../widgets/practice-year-end-board/index.js';

/** `/practice/year-end` (T-2013). Only a CA-firm context has clients; a partner or platform context picks a firm first. */
export function PracticeYearEndPage() {
  const { t } = useAppTranslation('practice');
  const { context } = useActingContext();
  if (context?.kind !== 'scope' || context.scopeType !== 'ca_firm' || !context.scopeId) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState icon={CalendarCheck} title={t('clients.noFirm.title')} description={t('clients.noFirm.body')} />
      </div>
    );
  }
  return <PracticeYearEndBoard firmId={context.scopeId} />;
}
