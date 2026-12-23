import { TDS_EXCLUSION_REASONS } from '@books/shared';
import type { TdsExclusionReason, TdsKind, TdsPendingRow } from '@books/shared';
import { useState } from 'react';

import { useExcludeTdsDocument } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select } from '../../../shared/ui/index.js';

/** "No tax on this one": leaves a document out, with the reason kept. It can be brought back at any time. */
export function ExcludeDocumentDialog({ kind, row, onClose }: { kind: TdsKind; row: TdsPendingRow; onClose: () => void }) {
  const { t } = useTdsTranslation();
  const exclude = useExcludeTdsDocument();
  const [reason, setReason] = useState<TdsExclusionReason>('not_covered');
  const [note, setNote] = useState('');

  async function submit() {
    try {
      await exclude.mutateAsync({ kind, sourceType: row.sourceType, sourceId: row.sourceId, reason, ...(note.trim() ? { note: note.trim() } : {}) });
      onClose();
    } catch {
      // shown through exclude.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !exclude.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tds:exclude.title')}</DialogTitle>
          <DialogDescription>{t('tds:exclude.description', { party: row.partyName, number: row.sourceNumber ?? '' })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {exclude.error ? <Alert tone="danger" title={translateApiError(exclude.error)} /> : null}
          <FormField label={t('tds:exclude.reason')} required>
            <Select
              value={reason}
              onValueChange={(v) => setReason(v as TdsExclusionReason)}
              options={TDS_EXCLUSION_REASONS.map((r) => ({ value: r, label: t(`tds:exclusionReason.${r}`) }))}
            />
          </FormField>
          <FormField label={t('tds:record.note')}>
            <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={exclude.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={exclude.isPending} onClick={() => void submit()}>
            {t('tds:exclude.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
