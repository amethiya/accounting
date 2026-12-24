import type { BankingDocumentDetail, BankingDocumentSummary } from '@books/shared';
import { useState } from 'react';

import { RecordInvoiceReceiptDialog } from './RecordInvoiceReceiptDialog.js';
import { useInvalidateBanking } from '../../../entities/banking-document/index.js';
import { discardSalesReceipt, getSalesReceipt } from '../../../shared/api/banking.js';
import { translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface InvoiceReceiptDraftActionsProps {
  /** The user's own draft receipt (from the Sales User receipts list). */
  receipt: BankingDocumentSummary;
  invoice: { id: string; number: string; partyId: string; partyName: string };
}

/**
 * Edit and Discard on the Sales User's own draft or returned receipt (T-1612 D4; T-1603 #14, `sales.edit`). A receipt waiting with
 * the accountant (submitted) offers neither: it is theirs to approve or return. Each action reads the receipt first, so the version
 * it acts on is the one currently saved.
 */
export function InvoiceReceiptDraftActions({ receipt, invoice }: InvoiceReceiptDraftActionsProps) {
  const { t } = useBankingTranslation();
  const invalidate = useInvalidateBanking();
  const [editing, setEditing] = useState<BankingDocumentDetail | null>(null);
  const [discarding, setDiscarding] = useState<BankingDocumentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  if (receipt.review?.state === 'submitted') return null;

  async function open(action: 'edit' | 'discard') {
    setLoading(true);
    try {
      const detail = await getSalesReceipt(receipt.id);
      if (action === 'edit') setEditing(detail);
      else setDiscarding(detail);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <span className="flex gap-1">
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => void open('edit')}>
          {t('banking:payments.dialog.edit')}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => void open('discard')}>
          {t('banking:payments.dialog.discard')}
        </Button>
      </span>
      {editing ? (
        <RecordInvoiceReceiptDialog
          open
          onOpenChange={(next) => {
            if (!next) setEditing(null);
          }}
          invoice={invoice}
          draft={editing}
        />
      ) : null}
      {discarding ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setDiscarding(null);
          }}
          tone="danger"
          title={t('banking:payments.dialog.discardTitle')}
          description={t('banking:payments.dialog.discardBody')}
          confirmLabel={t('banking:payments.dialog.discard')}
          cancelLabel={t('common:actions.cancel')}
          onConfirm={async () => {
            try {
              await discardSalesReceipt(discarding.id, discarding.version);
            } catch (error) {
              toast({ tone: 'danger', title: translateApiError(error) });
              void invalidate();
              throw error;
            }
            toast({ tone: 'success', title: t('banking:toast.discarded') });
            void invalidate();
          }}
        />
      ) : null}
    </>
  );
}
