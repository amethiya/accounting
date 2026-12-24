import type { PortalUploadView } from '@books/shared';
import { useEffect, useState } from 'react';

import { AiState, useAiRun } from '../../entities/ai/index.js';
import { askPhotoCheck } from '../../shared/api/ai.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, StatusChip } from '../../shared/ui/index.js';

/** More photos than this are sent without a look at each, so that one tap never costs a lot. */
export const MOST_PHOTOS_CHECKED = 10;
export const isPhoto = (file: Pick<PortalUploadView, 'contentType'>): boolean => ['image/jpeg', 'image/png', 'image/webp'].includes(file.contentType);

/** Says at once when a photo cannot be read, while the paper is still in the customer's hand (M57). The papers are sent already; closing changes nothing. */
export function PhotoCheckDialog({ photos, onSendAgain, onClose }: { photos: PortalUploadView[]; onSendAgain: () => void; onClose: () => void }) {
  const { t } = useAppTranslation('ai');
  const [bad, setBad] = useState<ReadonlySet<string>>(new Set());
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('photo.title')}</DialogTitle>
          <DialogDescription>{t('photo.description')}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-border">
          {photos.map((photo) => (
            <Photo key={photo.id} photo={photo} onBad={() => setBad((before) => (before.has(photo.id) ? before : new Set(before).add(photo.id)))} />
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" variant={bad.size > 0 ? 'secondary' : 'primary'} onClick={onClose}>
            {t('photo.close')}
          </Button>
          {bad.size > 0 ? (
            <Button type="button" onClick={onSendAgain}>
              {t('photo.again')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Photo({ photo, onBad }: { photo: PortalUploadView; onBad: () => void }) {
  const { t } = useAppTranslation('ai');
  const run = useAiRun('photo_check');
  const { ask, result } = run;
  // The same photo is looked at once: the server gives the first answer again.
  useEffect(() => ask(() => askPhotoCheck(photo.id)), [photo.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const isBad = result !== null && !result.ok;
  useEffect(() => {
    if (isBad) onBad();
  }, [isBad]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <li className="flex flex-col gap-1 py-3 text-sm">
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-text">{photo.fileName}</span>
        {result ? <StatusChip tone={result.ok ? 'success' : 'danger'}>{t(result.ok ? 'photo.ok' : 'photo.bad')}</StatusChip> : null}
      </span>
      {isBad ? <span className="text-danger">{t(`photo.problem.${result.problem ?? 'blurred'}`)}</span> : null}
      {run.problem || run.failure ? <span className="text-text-muted">{t('photo.unchecked')}</span> : <AiState state={run} waitingText={t('photo.looking')} />}
    </li>
  );
}
