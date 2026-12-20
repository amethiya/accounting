import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateBanking } from '../../../entities/banking-document/index.js';
import { discardBankingDocument } from '../../../shared/api/banking.js';
import type { BankingKind } from '../../../shared/api/banking.js';
import { translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardBankingActionProps {
  kind: BankingKind;
  document: { id: string; version: number };
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`banking.edit`): drops an unnumbered draft that is not under review, behind a danger confirmation. */
export function DiscardBankingAction({ kind, document: doc, onDiscarded, onStale }: DiscardBankingActionProps) {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardBankingDocument(kind, doc.id, doc.version) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('banking:toast.discarded') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="banking.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('banking:actions.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('banking:discard.title')}
        description={t('banking:discard.body')}
        confirmLabel={t('banking:discard.confirm')}
        consequences={
          <ul>
            <li>{t('banking:discard.consequence1')}</li>
            <li>{t('banking:discard.consequence2')}</li>
          </ul>
        }
        onConfirm={confirm}
      />
    </Can>
  );
}
