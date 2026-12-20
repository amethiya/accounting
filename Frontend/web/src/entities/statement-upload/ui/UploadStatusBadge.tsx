import type { StatementUploadStatus } from '@books/shared';

import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { statusTone } from '../../../shared/lib/status-tone.js';
import { Spinner, StatusChip } from '../../../shared/ui/index.js';

/** The upload status, always as text; Queued and Processing also carry a spinner (design system section 7). */
export function UploadStatusBadge({ status }: { status: StatementUploadStatus }) {
  const { t } = useStatementTranslation();
  const inFlight = status === 'queued' || status === 'processing';
  return (
    <StatusChip tone={statusTone('statement', status)} dot={!inFlight}>
      {inFlight ? <Spinner size={10} aria-hidden="true" className="border-current border-t-transparent" /> : null}
      {enumLabel(t, 'statementUploadStatus', status)}
    </StatusChip>
  );
}
