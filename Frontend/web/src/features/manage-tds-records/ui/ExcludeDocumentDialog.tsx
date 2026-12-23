import { TDS_EXCLUSION_REASONS } from '@books/shared';
import type { TdsExclusionReason, TdsKind, TdsPendingRow } from '@books/shared';

import { useExcludeTdsDocument } from '../../../entities/tds/index.js';
import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { FormDialog } from '../../../shared/ui/index.js';

/** "No tax on this one": leaves a document out, with the reason kept. It can be brought back at any time. */
export function ExcludeDocumentDialog({ kind, row, onClose }: { kind: TdsKind; row: TdsPendingRow; onClose: () => void }) {
  const { t } = useTdsTranslation();
  const exclude = useExcludeTdsDocument();
  return (
    <FormDialog
      onClose={onClose}
      title={t('tds:exclude.title')}
      description={t('tds:exclude.description', { party: row.partyName, number: row.sourceNumber ?? '' })}
      submitLabel={t('tds:exclude.confirm')}
      initialValues={{ reason: 'not_covered' as TdsExclusionReason, note: '' }}
      onSubmit={async (_, { values: { reason, note } }) => {
        await exclude.mutateAsync({ kind, sourceType: row.sourceType, sourceId: row.sourceId, reason, ...(note.trim() ? { note: note.trim() } : {}) });
        onClose();
      }}
      fields={[
        {
          name: 'reason',
          type: 'select',
          label: t('tds:exclude.reason'),
          required: true,
          options: TDS_EXCLUSION_REASONS.map((r) => ({ value: r, label: t(`tds:exclusionReason.${r}`) })),
        },
        { name: 'note', type: 'text', label: t('tds:record.note'), validation: { maxLength: 500 } },
      ]}
    />
  );
}
