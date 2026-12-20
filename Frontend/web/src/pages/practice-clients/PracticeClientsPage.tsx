import { Briefcase } from 'lucide-react';

import { useMyScopes } from '../../features/switch-acting-context/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { EmptyState } from '../../shared/ui/index.js';
import { PracticeClientList } from '../../widgets/practice-client-list/index.js';

/**
 * `/practice/clients`: the main screen of practice mode (T-0603 C). Only a CA-firm context has a
 * client list; a partner or platform context asks the user to pick one of their firms first.
 */
export function PracticeClientsPage() {
  const { t } = useAppTranslation('practice');
  const { context, via } = useActingContext();
  const scopes = useMyScopes();

  if (context?.kind !== 'scope' || context.scopeType !== 'ca_firm' || !context.scopeId) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <EmptyState
          icon={<Briefcase className="h-8 w-8" />}
          title={t('clients.noFirm.title')}
          description={t('clients.noFirm.body')}
        />
      </div>
    );
  }

  const firmId = context.scopeId;
  const firmName = scopes.data?.find((scope) => scope.scopeType === 'ca_firm' && scope.scopeId === firmId)?.name ?? via?.name ?? null;
  return <PracticeClientList firmId={firmId} firmName={firmName} />;
}
