import { Navigate } from 'react-router-dom';

import { SalesDocumentPage } from './SalesDocumentPage.js';
import { INVOICES_PATH, SALES_TYPE_FEATURE_KEY, useSalesDefaults } from '../../entities/sales-document/index.js';
import type { SalesOrderLikeType } from '../../shared/api/sales.js';
import { Skeleton } from '../../shared/ui/index.js';
import { SalesDocumentList } from '../../widgets/sales-document-list/index.js';

/**
 * A switched-off feature hides its list and its new-document form (T-1312 D1; the API refuses a create with
 * `SALES_FEATURE_DISABLED` anyway). Fail closed: nothing renders until the company's defaults say the feature is on.
 * Existing documents still open by direct link, so the view route is not gated.
 */
function FeatureGate({ type, children }: { type: SalesOrderLikeType; children: React.ReactNode }) {
  const defaults = useSalesDefaults();
  if (defaults.isLoading) return <Skeleton className="h-40 w-full" />;
  if (!defaults.data?.features[SALES_TYPE_FEATURE_KEY[type]]) return <Navigate to={INVOICES_PATH} replace />;
  return <>{children}</>;
}

/** `/sales/quotations` (T-1312 D1): the quotation list inside the Sales frame. */
export function SalesQuotationsPage() {
  return (
    <FeatureGate type="quotation">
      <SalesDocumentList type="quotation" />
    </FeatureGate>
  );
}

/** `/sales/quotations/new` and `/sales/quotations/:id`. */
export function SalesQuotationPage() {
  return <SalesDocumentPage type="quotation" gate={(children) => <FeatureGate type="quotation">{children}</FeatureGate>} />;
}

/** `/sales/proformas`. */
export function SalesProformasPage() {
  return (
    <FeatureGate type="proforma_invoice">
      <SalesDocumentList type="proforma_invoice" />
    </FeatureGate>
  );
}

/** `/sales/proformas/new` and `/sales/proformas/:id`. */
export function SalesProformaPage() {
  return <SalesDocumentPage type="proforma_invoice" gate={(children) => <FeatureGate type="proforma_invoice">{children}</FeatureGate>} />;
}

/** `/sales/orders`. */
export function SalesOrdersPage() {
  return (
    <FeatureGate type="sales_order">
      <SalesDocumentList type="sales_order" />
    </FeatureGate>
  );
}

/** `/sales/orders/new` and `/sales/orders/:id`. */
export function SalesOrderPage() {
  return <SalesDocumentPage type="sales_order" gate={(children) => <FeatureGate type="sales_order">{children}</FeatureGate>} />;
}

/** `/sales/challans`. */
export function SalesChallansPage() {
  return (
    <FeatureGate type="delivery_challan">
      <SalesDocumentList type="delivery_challan" />
    </FeatureGate>
  );
}

/** `/sales/challans/new` and `/sales/challans/:id`. */
export function SalesChallanPage() {
  return <SalesDocumentPage type="delivery_challan" gate={(children) => <FeatureGate type="delivery_challan">{children}</FeatureGate>} />;
}
