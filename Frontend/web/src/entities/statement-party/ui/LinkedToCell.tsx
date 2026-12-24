import type { StatementPartyResponse } from '@books/shared';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { Badge } from '../../../shared/ui/index.js';

/** "Linked to" cell: the Masters party with its type, "(auto)" when the engine linked it, or muted "Not linked". */
export function LinkedToCell({ party }: { party: Pick<StatementPartyResponse, 'linkedParty' | 'linkSource' | 'linkedLedger'> }) {
  const { t } = useStatementTranslation();
  if (party.linkedLedger) {
    return <Badge variant="info">{t('statement:parties.linkedTo.ledger', { name: party.linkedLedger.name })}</Badge>;
  }
  if (!party.linkedParty) {
    return <span className="text-text-muted">{t('statement:parties.linkedTo.none')}</span>;
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span>{party.linkedParty.name}</span>
      <Badge variant="neutral">{enumLabel(t, 'partyType', party.linkedParty.partyType)}</Badge>
      {party.linkSource === 'auto' ? <span className="text-xs text-text-muted">{t('statement:parties.linkedTo.auto')}</span> : null}
    </span>
  );
}
