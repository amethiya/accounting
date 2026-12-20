export * from './ui/SalesDocumentEntry.js';
export * from './ui/SalesEntryShortcutSheet.js';
// The totals panel lives in the entity so other widgets (credit notes) can use it without importing this widget.
export { SalesTotalsPanel } from '../../entities/sales-document/index.js';
export type { SalesTotalsPanelProps } from '../../entities/sales-document/index.js';
