import type { SalesDocumentDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { useInvalidateSales } from '../../../entities/sales-document/index.js';
import { setQuotationOutcome } from '../../../shared/api/sales.js';
import type { QuotationOutcomeValue } from '../../../shared/api/sales.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';

export interface QuotationOutcomeActionsProps {
  doc: SalesDocumentDetail;
  onChanged: () => void;
}

/**
 * Mark an issued quotation accepted or declined, or open it again (`sales.edit`, T-1304 D6). A quotation that already
 * has a live document made from it cannot be declined (the server refuses with `SALES_QUOTATION_OUTCOME_INVALID`),
 * so the button is disabled with the reason. Orders and invoices made from it are listed on the page.
 */
export function QuotationOutcomeActions({ doc, onChanged }: QuotationOutcomeActionsProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const mutation = useMutation({
    mutationFn: (outcome: QuotationOutcomeValue) => setQuotationOutcome(doc.id, outcome, doc.version),
  });
  if (doc.status !== 'issued' || doc.quotationOutcome === null) return null;
  const outcome = doc.quotationOutcome;
  const hasLiveTargets = doc.links.targets.some((target) => target.status !== 'voided' && target.status !== 'discarded');

  async function set(next: QuotationOutcomeValue) {
    try {
      await mutation.mutateAsync(next);
      toast({ tone: 'success', title: t(`sales:toast.outcome.${next}`) });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      void invalidate();
      onChanged();
    }
  }

  return (
    <Can permission="sales.edit">
      {outcome === 'open' ? (
        <>
          <Button type="button" variant="outline" loading={mutation.isPending} onClick={() => void set('accepted')}>
            {t('sales:actions.markAccepted')}
          </Button>
          <Button
            type="button"
            variant="outline"
            loading={mutation.isPending}
            disabled={hasLiveTargets}
            title={hasLiveTargets ? t('sales:quotation.cannotDecline') : undefined}
            onClick={() => void set('declined')}
          >
            {t('sales:actions.markDeclined')}
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" loading={mutation.isPending} onClick={() => void set('open')}>
          {t('sales:actions.reopenQuotation')}
        </Button>
      )}
    </Can>
  );
}
