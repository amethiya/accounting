import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateBanking } from '../../../entities/banking-document/index.js';
import { voidBankingDocument } from '../../../shared/api/banking.js';
import type { BankingKind } from '../../../shared/api/banking.js';
import { ApiError } from '../../../shared/api/client.js';
import { useBankingTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidBankingActionProps {
  kind: BankingKind;
  document: { id: string; version: number; number: string | null };
  onVoided: () => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/**
 * "Void" (`banking.delete`): a posted receipt or payment is voided with a written reason. The number stays in the register, the voucher
 * is voided and the documents it settled reopen (T-1603). A document already matched to the bank statement is refused with a plain
 * explanation; the Reconciliation link joins when T-1614 lands.
 */
export function VoidBankingAction({ kind, document: doc, onVoided, onStale }: VoidBankingActionProps) {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => voidBankingDocument(kind, doc.id, doc.version, reason) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } catch (error) {
      if (error instanceof ApiError && error.reason === 'BANKING_RECON_ALREADY_MATCHED') {
        // A specific, actionable wording instead of the generic reconciled message; closes the dialog.
        toast({ tone: 'danger', title: t('banking:void.reconciled') });
        return;
      }
      onStale();
      throw error;
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t('banking:toast.voided') });
    onVoided();
  }

  return (
    <Can permission="banking.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('banking:actions.void')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('banking:void.title')}
        description={t('banking:void.body', { number: doc.number ?? '' })}
        reasonLabel={t('banking:void.reason')}
        confirmLabel={t('banking:void.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      >
        <ul className="list-disc pl-5 text-sm text-text">
          <li>{t('banking:void.consequence1')}</li>
          <li>{t('banking:void.consequence2')}</li>
          <li>{t('banking:void.consequence3')}</li>
        </ul>
      </ReasonDialog>
    </Can>
  );
}
