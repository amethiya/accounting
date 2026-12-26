import { useState, type FormEvent } from 'react';

import { uploadCertificate } from '../../../shared/api/printing.js';
import { useModuleMutation } from '../../../shared/hooks/useModuleData.js';
import { translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

/** The certificate file and its password. Both go to the server once and are not kept in the page. */
export function CertificateDialog({ onClose }: { onClose: () => void }) {
  const { t } = useSettingsTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const send = useModuleMutation(uploadCertificate);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    try {
      await send.mutateAsync({ file, password });
      toast({ tone: 'success', title: t('settings:signature.certificateSaved') });
      onClose();
    } catch {
      setPassword('');
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !send.isPending && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t('settings:signature.addCertificate')}</DialogTitle>
            <DialogDescription>{t('settings:signature.certificateBody')}</DialogDescription>
          </DialogHeader>
          {send.error ? <Alert tone="danger" title={translateApiError(send.error)} /> : null}
          <FormField label={t('settings:signature.file')} required>
            <Input type="file" accept=".pfx,.p12" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </FormField>
          <FormField label={t('settings:signature.password')} required>
            <Input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={send.isPending} onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" loading={send.isPending} disabled={!file}>
              {t('settings:signature.saveCertificate')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
