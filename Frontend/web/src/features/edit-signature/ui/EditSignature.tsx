import type { SignatureView } from '@books/shared';
import { BadgeCheck, PenLine, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { CertificateDialog } from './CertificateDialog.js';
import { fetchSignatureImage, getSignature, removeCertificate, removeSignatureImage, uploadSignatureImage } from '../../../shared/api/printing.js';
import { useModuleMutation, useModuleQuery } from '../../../shared/hooks/useModuleData.js';
import { translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { Alert, ApiErrorState, Button, ConfirmDialog, SectionCard, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';

/** The signature put on printed documents (T-6510): a picture, and a certificate that signs the PDF itself. */
export function EditSignature({ canEdit }: { canEdit: boolean }) {
  const { t } = useSettingsTranslation();
  const query = useModuleQuery(['settings', 'signature'], getSignature);
  const [dialog, setDialog] = useState<'certificate' | 'removeImage' | 'removeCertificate' | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const upload = useModuleMutation(uploadSignatureImage);
  const dropImage = useModuleMutation(removeSignatureImage);
  const dropCertificate = useModuleMutation(removeCertificate);
  const problem = upload.error ?? dropImage.error ?? dropCertificate.error;
  const view = query.data;

  return (
    <SectionCard title={t('settings:signature.title')} description={t('settings:signature.description')} className="max-w-3xl">
      {query.error ? (
        <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('settings:signature.what')} />
      ) : !view ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <div className="flex flex-col gap-6">
          {problem ? <Alert tone="danger" title={translateApiError(problem)} /> : null}
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('settings:signature.image')}</h3>
            <p className="text-sm text-text-muted">{t('settings:signature.imageHint')}</p>
            <SignatureImage image={view.image} />
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" loading={upload.isPending} onClick={() => input.current?.click()}>
                  <PenLine aria-hidden="true" className="h-4 w-4" />
                  {view.image ? t('settings:signature.replaceImage') : t('settings:signature.addImage')}
                </Button>
                {view.image ? (
                  <Button type="button" variant="outline" onClick={() => setDialog('removeImage')}>
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    {t('settings:signature.removeImage')}
                  </Button>
                ) : null}
                <input
                  ref={input}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label={t('settings:signature.addImage')}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) upload.mutate(file, { onSuccess: () => toast({ tone: 'success', title: t('settings:signature.imageSaved') }) });
                  }}
                />
              </div>
            ) : null}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('settings:signature.certificate')}</h3>
            <p className="text-sm text-text-muted">{t('settings:signature.certificateHint')}</p>
            {view.certificate ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <BadgeCheck aria-hidden="true" className="h-4 w-4 text-text-muted" />
                <span className="font-medium">{view.certificate.name}</span>
                <span className="text-text-muted">{t('settings:signature.validTo', { date: formatDate(view.certificate.validTo.slice(0, 10)) })}</span>
                <StatusChip tone={view.certificate.inForce ? 'success' : 'danger'}>{view.certificate.inForce ? t('settings:signature.inForce') : t('settings:signature.notInForce')}</StatusChip>
              </div>
            ) : null}
            {view.certificate && !view.certificate.inForce ? <Alert tone="warning" title={t('settings:signature.expired')} /> : null}
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => setDialog('certificate')}>
                  <BadgeCheck aria-hidden="true" className="h-4 w-4" />
                  {view.certificate ? t('settings:signature.replaceCertificate') : t('settings:signature.addCertificate')}
                </Button>
                {view.certificate ? (
                  <Button type="button" variant="outline" onClick={() => setDialog('removeCertificate')}>
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    {t('settings:signature.removeCertificate')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      )}
      {dialog === 'certificate' ? <CertificateDialog onClose={() => setDialog(null)} /> : null}
      <ConfirmDialog
        open={dialog === 'removeImage' || dialog === 'removeCertificate'}
        onOpenChange={(open) => !open && setDialog(null)}
        tone="danger"
        title={dialog === 'removeCertificate' ? t('settings:signature.removeCertificateTitle') : t('settings:signature.removeImageTitle')}
        description={t('settings:signature.removeBody')}
        confirmLabel={dialog === 'removeCertificate' ? t('settings:signature.removeCertificate') : t('settings:signature.removeImage')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={async () => {
          // A refusal is shown above; the dialog only closes.
          await (dialog === 'removeCertificate' ? dropCertificate : dropImage).mutateAsync(undefined).catch(() => undefined);
        }}
      />
    </SectionCard>
  );
}

function SignatureImage({ image }: { image: SignatureView['image'] }) {
  const { t } = useSettingsTranslation();
  const query = useModuleQuery(['settings', 'signature', 'image', image?.updatedAt], fetchSignatureImage, image !== null);
  const blob = image ? query.data?.blob : undefined;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return (
    <div className="flex h-24 w-full items-center justify-center rounded-md border border-dashed border-border-strong bg-surface-muted p-2 sm:w-64">
      {url ? <img src={url} alt={t('settings:signature.imageAlt')} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-text-subtle">{image ? null : t('settings:signature.noImage')}</span>}
    </div>
  );
}
