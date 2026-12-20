export * from './ui/PurchaseDocumentEntry.js';
export * from './ui/PurchaseEntryShortcutSheet.js';
// The totals panel lives in the entity so other widgets can use it without importing this widget.
export { PurchaseTotalsPanel } from '../../entities/purchase-document/index.js';
export type { PurchaseTotalsPanelProps } from '../../entities/purchase-document/index.js';
