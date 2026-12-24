import type { Gst2bUploadView } from '@books/shared';
import { UploadCloud } from 'lucide-react';
import { useState } from 'react';

import { UploadGstr2bPanel } from './UploadGstr2bPanel.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../shared/ui/index.js';

export interface UploadGstr2bDialogProps {
  onReady: (upload: Gst2bUploadView) => void;
  variant?: 'primary' | 'outline';
}

/** The "Upload GSTR-2B" button of the page header (`gst.create`): opens the same panel in a dialog, for a newer version of the month. */
export function UploadGstr2bDialog({ onReady, variant = 'primary' }: UploadGstr2bDialogProps) {
  const { t } = useGstTranslation();
  const canCreate = usePermission('gst.create');
  const [open, setOpen] = useState(false);
  if (!canCreate) return null;
  return (
    <>
      <Button type="button" variant={variant} onClick={() => setOpen(true)}>
        <UploadCloud aria-hidden="true" className="size-4" />
        {t('gst:itc.upload.button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('gst:itc.upload.button')}</DialogTitle>
            <DialogDescription>{t('gst:itc.upload.dialogHint')}</DialogDescription>
          </DialogHeader>
          <UploadGstr2bPanel
            onReady={(upload) => {
              setOpen(false);
              onReady(upload);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
