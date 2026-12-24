import type { SalesDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Copy } from 'lucide-react';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { copyInvoice } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';

export interface CopyInvoiceActionProps {
  id: string;
  /** Opens the new draft. */
  onCopied: (document: SalesDocumentDetail) => void;
}

/** "Copy" (`sales.create`): a new draft dated today with the same customer and lines, no number and no links (T-1302 D11). */
export function CopyInvoiceAction({ id, onCopied }: CopyInvoiceActionProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const mutation = useMutation({ mutationFn: () => copyInvoice(id) });

  async function copy() {
    try {
      const document = await mutation.mutateAsync();
      void invalidate();
      toast({ tone: 'success', title: t('sales:toast.copied') });
      onCopied(document);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  return (
    <Can permission="sales.create">
      <Button type="button" variant="outline" loading={mutation.isPending} onClick={() => void copy()}>
        <Copy aria-hidden="true" className="h-4 w-4" />
        {t('sales:actions.copy')}
      </Button>
    </Can>
  );
}
