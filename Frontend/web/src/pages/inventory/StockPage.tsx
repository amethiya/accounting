import { StockSummaryTable } from '../../widgets/stock-summary-table/index.js';

/** `/inventory/stock` (T-1207 D1): stock on hand at any date, per item and per godown. */
export function StockPage() {
  return <StockSummaryTable />;
}
