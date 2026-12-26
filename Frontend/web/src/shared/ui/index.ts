// Re-export point so app code imports primitives from `shared/ui`, never
// straight from `@books/ui`, keeping the FSD boundary rule enforceable.
export * from '@books/ui';

// Local primitives built for this app (no equivalent exists in `@books/ui`
// yet), so consumers don't have to deep-import them (T-0208).
export * from './ApiErrorState.js';
export * from './Can.js';
export * from './DisabledReason.js';
export * from './FreeGoods.js';
export * from './LineEditor.js';
export * from './LotList.js';
export * from './MoreActions.js';
export * from './PrintButton.js';
export * from './PrintSheet.js';
export * from './ReasonDialog.js';
export * from './RowActionsMenu.js';
export * from './RecordActions.js';
export * from './RecordTable.js';
export * from './recordColumn.js';
export * from './ReportErrorState.js';
export * from './MasterStatusChip.js';
export * from './PoweredBy.js';
export * from './VoucherLink.js';
export { SaveTip } from './SaveTip.js';
export { ScrollTarget } from './ScrollTarget.js';
