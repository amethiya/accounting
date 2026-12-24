import { useInvalidateClientRequests } from '../../../entities/client-request/index.js';
import { removeClientRequestFile } from '../../../shared/api/client-requests.js';
import { translateApiError, useRequestsTranslation } from '../../../shared/i18n/index.js';
import { ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface RemoveRequestFileDialogProps {
  requestId: string;
  file: { id: string; fileName: string } | null;
  companyId?: string | undefined;
  onOpenChange: (open: boolean) => void;
}

/**
 * Remove a file the person uploaded (T-1811 D7). Offered only within the server's rules (uploader, open request,
 * under 24 hours); a refusal such as `CLIENT_REQUEST_FILE_LOCKED` is shown translated through `errors:`.
 */
export function RemoveRequestFileDialog({ requestId, file, companyId, onOpenChange }: RemoveRequestFileDialogProps) {
  const { t } = useRequestsTranslation();
  const invalidate = useInvalidateClientRequests(companyId);
  return (
    <ConfirmDialog
      open={file !== null}
      onOpenChange={onOpenChange}
      tone="danger"
      title={t('requests:removeFile.title')}
      description={t('requests:removeFile.description', { name: file?.fileName ?? '' })}
      confirmLabel={t('requests:removeFile.confirm')}
      cancelLabel={t('requests:removeFile.cancel')}
      onConfirm={async () => {
        if (!file) return;
        try {
          await removeClientRequestFile(requestId, file.id, companyId);
        } catch (e) {
          toast({ tone: 'danger', title: translateApiError(e) });
          await invalidate();
          throw e;
        }
        toast({ tone: 'success', title: t('requests:removeFile.done') });
        await invalidate();
      }}
    />
  );
}
