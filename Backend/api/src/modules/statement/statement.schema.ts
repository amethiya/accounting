import { z } from 'zod';

/**
 * The statement module's request/response schemas live in `@books/shared`
 * (M2-D14) so the UI forms, the API and the parser request share one
 * definition. This file re-exports them verbatim, the same way
 * `masters.schema.ts` does — no other backend import path needs to know where
 * they really live.
 */
export {
  applyBankRulesResult,
  bankRuleResponse,
  bankRulesResponse,
  previewBankRuleBody,
  previewBankRuleResult,
  saveBankRuleBody,
  saveBankRuleResult,
  setBankRuleStatusBody,
  type PreviewBankRuleBody,
  type SaveBankRuleBody,
  type SetBankRuleStatusBody,
  assignTxnsBody,
  bulkTxnResult,
  createMastersPartyBody,
  createStatementPartyBody,
  listStatementPartiesQuery,
  statementExportAllQuery,
  statementExportQuery,
  listStatementTxnsQuery,
  listStatementUploadsQuery,
  mergeStatementPartyBody,
  settleLedgerBody,
  postPreview,
  postPreviewBody,
  postResult,
  postTxnsBody,
  unpostResult,
  unpostTxnsBody,
  statementPartyResponse,
  statementSummaryQuery,
  statementSummaryResponse,
  statementTxnListResponse,
  statementTxnResponse,
  unassignTxnsBody,
  updateStatementPartyBody,
  updateStatementTxnBody,
  retryStatementUploadBody,
  statementUploadAccepted,
  statementUploadResponse,
  submitColumnMappingBody,
  uploadStatementFields,
  type AssignTxnsBody,
  type CreateMastersPartyBody,
  type CreateStatementPartyBody,
  type ListStatementPartiesQuery,
  type StatementExportAllQuery,
  type StatementExportQuery,
  type ListStatementTxnsQuery,
  type ListStatementUploadsQuery,
  type MergeStatementPartyBody,
  type SettleLedgerBody,
  type PostPreviewBody,
  type PostTxnsBody,
  type UnpostTxnsBody,
  type StatementSummaryQuery,
  type UnassignTxnsBody,
  type UpdateStatementPartyBody,
  type UpdateStatementTxnBody,
  type RetryStatementUploadBody,
  type StatementUploadAccepted,
  type StatementUploadResponse,
  type SubmitColumnMappingBody,
  type UploadStatementFields,
} from '@books/shared';

/** Path param shared by every `/statement/uploads/:id...` route. */
export const idParams = z.object({ id: z.string().uuid() });
export type IdParams = z.infer<typeof idParams>;
