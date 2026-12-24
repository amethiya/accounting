import { useQueryClient } from '@tanstack/react-query';

import { useAiStatus, useAiStatusKey } from '../../entities/ai/index.js';
import { setAiAgreement } from '../../shared/api/ai.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormDialog } from '../../shared/ui/index.js';

/** The customer's yes before anything of theirs goes to an AI company. An accountant says that the customer gave it in writing. */
export function AgreementDialog({ onClose, onAgreed }: { onClose: () => void; onAgreed: () => void }) {
  const { t } = useAppTranslation('ai');
  const queryClient = useQueryClient();
  const key = useAiStatusKey();
  const { company } = useAiStatus();
  const name = useSessionStore((s) => s.via?.name ?? '');
  if (!company?.canChange) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('agree.notYet')}</DialogTitle>
            <DialogDescription>{t('agree.askOwner')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('agree.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  const written = company.needsWritten;
  return (
    <FormDialog
      title={t('agree.title')}
      description={written ? t('agree.firm') : t('agree.owner')}
      onClose={onClose}
      initialValues={{ ok: false }}
      fields={[{ name: 'ok', type: 'checkbox', label: written ? t('agree.written', { name }) : t('agree.yes'), validation: { custom: (value) => (value === true ? undefined : t('agree.tick')) } }]}
      submitLabel={t('agree.save')}
      onSubmit={async () => {
        queryClient.setQueryData(key, await setAiAgreement({ agreed: true, written }));
        onAgreed();
      }}
    >
      {() => (
        <ul className="list-disc space-y-1 pl-5 text-sm text-text-muted">
          <li>{t('agree.sent')}</li>
          <li>{t('agree.never')}</li>
          <li>{t('agree.stop')}</li>
        </ul>
      )}
    </FormDialog>
  );
}
