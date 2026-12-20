import type { ClientRequestKind } from '@books/shared';
import { FileQuestion, FileUp, MessageCircleQuestion } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { enumLabel, useRequestsTranslation } from '../../../shared/i18n/index.js';

const ICON: Record<ClientRequestKind, LucideIcon> = { query: FileQuestion, document: FileUp, question: MessageCircleQuestion };

/** The kind of a request (query, document request, question) with its icon. */
export function RequestKindLabel({ kind }: { kind: ClientRequestKind }) {
  const { t } = useRequestsTranslation();
  const Icon = ICON[kind];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-text">
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />
      {enumLabel(t, 'clientRequestKind', kind)}
    </span>
  );
}
