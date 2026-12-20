import { z } from 'zod';
/**
 * The statement module's request/response schemas live in `@books/shared`
 * (M2-D14) so the UI forms, the API and the parser request share one
 * definition. This file re-exports them verbatim, the same way
 * `masters.schema.ts` does — no other backend import path needs to know where
 * they really live.
 */
export { assignTxnsBody, bulkTxnResult, createMastersPartyBody, createStatementPartyBody, listStatementPartiesQuery, statementExportAllQuery, statementExportQuery, listStatementTxnsQuery, listStatementUploadsQuery, mergeStatementPartyBody, settleLedgerBody, postPreview, postPreviewBody, postResult, postTxnsBody, unpostResult, unpostTxnsBody, statementPartyResponse, statementSummaryQuery, statementSummaryResponse, statementTxnListResponse, statementTxnResponse, unassignTxnsBody, updateStatementPartyBody, updateStatementTxnBody, retryStatementUploadBody, statementUploadAccepted, statementUploadResponse, submitColumnMappingBody, uploadStatementFields, } from '@books/shared';
/** Path param shared by every `/statement/uploads/:id...` route. */
export const idParams = z.object({ id: z.string().uuid() });
//# sourceMappingURL=statement.schema.js.map