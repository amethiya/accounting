import type { SalesDocumentDetail, SalesDocumentSummary } from '@books/shared';
import { useState } from 'react';

import { ConvertSalesDocumentDialog } from './ConvertSalesDocumentDialog.js';
import type { ConversionTarget } from './ConvertSalesDocumentDialog.js';
import { SALES_TYPE_FEATURE_KEY, useSalesDefaults } from '../../../entities/sales-document/index.js';
import type { SalesWrite } from '../../../shared/api/sales.js';
import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { Button, Can } from '../../../shared/ui/index.js';

/** Which conversions each source type offers (T-1304 D8). */
const OFFERS = {
  quotation: ['sales_order', 'proforma_invoice', 'sales_invoice'],
  proforma_invoice: ['sales_invoice'],
  sales_order: ['delivery_challan', 'sales_invoice'],
  delivery_challan: ['sales_invoice'],
} as const satisfies Record<string, readonly ConversionTarget[]>;

const ACTION_LABEL = {
  'quotation:sales_order': 'sales:convert.action.quotationToOrder',
  'quotation:proforma_invoice': 'sales:convert.action.quotationToProforma',
  'proforma_invoice:sales_invoice': 'sales:convert.action.proformaToInvoice',
  'quotation:sales_invoice': 'sales:convert.action.quotationToInvoice',
  'sales_order:delivery_challan': 'sales:convert.action.orderToChallan',
  'sales_order:sales_invoice': 'sales:convert.action.orderToInvoice',
  'delivery_challan:sales_invoice': 'sales:convert.action.challanToInvoice',
} as const;

const featureOf = (target: ConversionTarget) => (target === 'sales_invoice' ? null : SALES_TYPE_FEATURE_KEY[target]);

export interface ConvertSalesDocumentActionsProps {
  doc: SalesDocumentDetail;
  onConverted: (result: SalesWrite) => void;
}

/**
 * The conversion buttons of an issued quotation, order or challan (T-1312 D5; `sales.create`): Convert to sales order /
 * Create proforma invoice /
 * Convert to invoice; Create invoice; Create challan / Create invoice; Create invoice. A target whose feature is off is disabled with
 * the reason (a proforma is not offered at all); a closed order or a declined quotation disables all of them (`SALES_CONVERSION_SOURCE_INVALID`), and
 * Reopen restores them.
 */
export function ConvertSalesDocumentActions({ doc, onConverted }: ConvertSalesDocumentActionsProps) {
  const { t } = useSalesTranslation();
  const defaults = useSalesDefaults();
  const [target, setTarget] = useState<ConversionTarget | null>(null);
  if (doc.status !== 'issued' || !(doc.docType in OFFERS)) return null;
  const offered = OFFERS[doc.docType as keyof typeof OFFERS].filter((to) => to !== 'proforma_invoice' || defaults.data?.features.proformaInvoices === true);
  const closed = doc.docType === 'sales_order' && doc.closedAt !== null;
  const declined = doc.docType === 'quotation' && doc.quotationOutcome === 'declined';
  const blockedReason = closed ? t('sales:convert.blocked.closed') : declined ? t('sales:convert.blocked.declined') : null;
  const expiredOn = doc.docType === 'quotation' && doc.validUntil && doc.validUntil < todayIso() ? doc.validUntil : null;

  return (
    <Can permission="sales.create">
      {offered.map((to, index) => {
        const feature = featureOf(to);
        // Fail closed: until the company's defaults arrive, a feature-gated target is not offered as available.
        const off = feature !== null && defaults.data?.features[feature] !== true;
        const reason = blockedReason ?? (off ? t('sales:convert.blocked.featureOff') : null);
        return (
          <Button key={to} type="button" variant={index === 0 ? 'primary' : 'outline'} disabled={reason !== null} title={reason ?? undefined} onClick={() => setTarget(to)}>
            {t(ACTION_LABEL[`${doc.docType as keyof typeof OFFERS}:${to}` as keyof typeof ACTION_LABEL])}
          </Button>
        );
      })}
      {target ? (
        <ConvertSalesDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) setTarget(null);
          }}
          targetType={target}
          customerId={doc.customer.id}
          sourceIds={[doc.id]}
          expiredOn={expiredOn}
          onConverted={onConverted}
        />
      ) : null}
    </Can>
  );
}

export interface ConvertChallansActionProps {
  /** The challans ticked in the list. */
  challans: readonly SalesDocumentSummary[];
  onConverted: (result: SalesWrite) => void;
}

/**
 * "Create invoice" for several challans at once (T-1312 D2, Q-SAL-22 A): only issued, not fully invoiced challans of one
 * customer and one place of supply can go on a single invoice, so the button says why when the selection cannot.
 */
export function ConvertChallansAction({ challans, onConverted }: ConvertChallansActionProps) {
  const { t } = useSalesTranslation();
  const [open, setOpen] = useState(false);
  const first = challans[0];
  const mixedCustomers = challans.some((c) => c.customer.id !== first?.customer.id);
  const mixedPlaces = challans.some((c) => c.placeOfSupply !== first?.placeOfSupply);
  const notEligible = challans.some((c) => c.status !== 'issued' || c.derivedStatus === 'invoiced');
  const reason = mixedCustomers
    ? t('sales:convert.blocked.customers')
    : mixedPlaces
      ? t('sales:convert.blocked.places')
      : notEligible
        ? t('sales:convert.blocked.notEligible')
        : null;
  if (!first) return null;
  return (
    <Can permission="sales.create">
      <Button type="button" disabled={reason !== null} title={reason ?? undefined} onClick={() => setOpen(true)}>
        {t('sales:convert.invoiceChallans', { count: challans.length })}
      </Button>
      {reason ? <span className="text-xs text-text-muted">{reason}</span> : null}
      {open ? (
        <ConvertSalesDocumentDialog
          open
          onOpenChange={setOpen}
          targetType="sales_invoice"
          customerId={first.customer.id}
          sourceIds={challans.map((c) => c.id)}
          onConverted={onConverted}
        />
      ) : null}
    </Can>
  );
}
