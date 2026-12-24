import { paginated } from '@books/shared';

import * as controller from './statement.controller.js';
import {
  applyBankRulesResult,
  assignTxnsBody,
  bankRuleResponse,
  bankRulesResponse,
  bulkTxnResult,
  createMastersPartyBody,
  createStatementPartyBody,
  idParams,
  listStatementPartiesQuery,
  statementExportAllQuery,
  statementExportQuery,
  listStatementTxnsQuery,
  listStatementUploadsQuery,
  mergeStatementPartyBody,
  settleLedgerBody,
  previewBankRuleBody,
  previewBankRuleResult,
  saveBankRuleBody,
  saveBankRuleResult,
  setBankRuleStatusBody,
  postPreview,
  postPreviewBody,
  postResult,
  postTxnsBody,
  retryStatementUploadBody,
  statementPartyResponse,
  statementSummaryQuery,
  statementSummaryResponse,
  statementTxnListResponse,
  statementTxnResponse,
  statementUploadAccepted,
  statementUploadResponse,
  submitColumnMappingBody,
  unassignTxnsBody,
  unpostResult,
  unpostTxnsBody,
  updateStatementPartyBody,
  updateStatementTxnBody,
} from './statement.schema.js';
import './statement.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The six Statement Engine ingest routes (T-0402), all under
 * `/api/v1/statement`. Every `requiredPermission` is written out literally at
 * the call site (never defaulted or inferred), so T-0207's `onRoute`
 * enumeration sees a real declaration per route. All resolve against
 * `company` scope only; the `COMPANY_REQUIRED` guard (`preValidation`, so it
 * runs before any body/multipart handling) and RLS underneath are what stop a
 * platform-scoped caller with no active company — the permission key alone is
 * necessary, never sufficient. None takes a company id from the client.
 */
export const statementRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/statement/uploads',
    {
      config: { requiredPermission: 'statement.create' },
      preValidation: controller.companyGuard,
      schema: {
        tags: ['statement'],
        consumes: ['multipart/form-data'],
        response: { 202: statementUploadAccepted },
      },
    },
    controller.uploadStatement,
  );

  app.get(
    '/statement/uploads',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], querystring: listStatementUploadsQuery, response: { 200: paginated(statementUploadResponse) } },
    },
    controller.listUploads,
  );

  app.get(
    '/statement/uploads/:id',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: statementUploadResponse } },
    },
    controller.getUpload,
  );

  app.post(
    '/statement/uploads/:id/mapping',
    {
      config: { requiredPermission: 'statement.create' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: submitColumnMappingBody, response: { 202: statementUploadAccepted } },
    },
    controller.submitMapping,
  );

  app.post(
    '/statement/uploads/:id/retry',
    {
      config: { requiredPermission: 'statement.create' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: retryStatementUploadBody, response: { 202: statementUploadAccepted } },
    },
    controller.retryUpload,
  );

  app.post(
    '/statement/uploads/:id/discard',
    {
      config: { requiredPermission: 'statement.delete' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: statementUploadResponse } },
    },
    controller.discardUpload,
  );

  // ---------------------------------------------------------------- T-0403

  app.get(
    '/statement/summary',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], querystring: statementSummaryQuery, response: { 200: statementSummaryResponse } },
    },
    controller.getSummary,
  );

  app.get(
    '/statement/txns',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], querystring: listStatementTxnsQuery, response: { 200: statementTxnListResponse } },
    },
    controller.listTxns,
  );

  app.get(
    '/statement/txns/:id',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: statementTxnResponse } },
    },
    controller.getTxn,
  );

  app.post(
    '/statement/txns/assign',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: assignTxnsBody, response: { 200: bulkTxnResult } },
    },
    controller.assignTxns,
  );

  app.post(
    '/statement/txns/unassign',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: unassignTxnsBody, response: { 200: bulkTxnResult } },
    },
    controller.unassignTxns,
  );

  app.patch(
    '/statement/txns/:id',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: updateStatementTxnBody, response: { 200: statementTxnResponse } },
    },
    controller.updateTxn,
  );

  app.post(
    '/statement/txns/:id/clear-duplicate',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: statementTxnResponse } },
    },
    controller.clearDuplicate,
  );

  app.get(
    '/statement/parties',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], querystring: listStatementPartiesQuery, response: { 200: paginated(statementPartyResponse) } },
    },
    controller.listParties,
  );

  app.get(
    '/statement/parties/:id',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: statementPartyResponse } },
    },
    controller.getParty,
  );

  app.post(
    '/statement/parties',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: createStatementPartyBody, response: { 201: statementPartyResponse } },
    },
    controller.createParty,
  );

  app.patch(
    '/statement/parties/:id',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: updateStatementPartyBody, response: { 200: statementPartyResponse } },
    },
    controller.updateParty,
  );

  app.post(
    '/statement/parties/:id/masters-party',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: createMastersPartyBody, response: { 201: statementPartyResponse } },
    },
    controller.createMastersParty,
  );

  app.put(
    '/statement/parties/:id/ledger',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: settleLedgerBody, response: { 200: statementPartyResponse } },
    },
    controller.settleLedger,
  );

  app.post(
    '/statement/parties/:id/merge',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: mergeStatementPartyBody, response: { 200: statementPartyResponse } },
    },
    controller.mergeParty,
  );

  // ---------------------------------------------------------------- T-0404

  app.get(
    '/statement/parties/:id/export',
    {
      config: { requiredPermission: 'statement.export' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, querystring: statementExportQuery },
    },
    controller.exportParty,
  );

  app.get(
    '/statement/exports/parties',
    {
      config: { requiredPermission: 'statement.export' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], querystring: statementExportAllQuery },
    },
    controller.exportAllParties,
  );

  // ---------------------------------------------------------------- T-0803

  app.post(
    '/statement/txns/post/preview',
    {
      config: { requiredPermission: 'statement.approve' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: postPreviewBody, response: { 200: postPreview } },
    },
    controller.previewPost,
  );

  app.post(
    '/statement/txns/post',
    {
      config: { requiredPermission: 'statement.approve' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: postTxnsBody, response: { 200: postResult } },
    },
    controller.postTxns,
  );

  app.post(
    '/statement/txns/unpost',
    {
      config: { requiredPermission: 'statement.approve' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: unpostTxnsBody, response: { 200: unpostResult } },
    },
    controller.unpostTxns,
  );

  // ---------------------------------------------------------------- T-5501 bank rules

  app.get(
    '/statement/rules',
    {
      config: { requiredPermission: 'statement.view' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], response: { 200: bankRulesResponse } },
    },
    controller.listRules,
  );

  app.post(
    '/statement/rules',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: saveBankRuleBody, response: { 201: saveBankRuleResult } },
    },
    controller.createRule,
  );

  app.post(
    '/statement/rules/preview',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], body: previewBankRuleBody, response: { 200: previewBankRuleResult } },
    },
    controller.previewRule,
  );

  app.post(
    '/statement/rules/apply',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], response: { 200: applyBankRulesResult } },
    },
    controller.applyRules,
  );

  app.put(
    '/statement/rules/:id',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: saveBankRuleBody, response: { 200: saveBankRuleResult } },
    },
    controller.updateRule,
  );

  app.patch(
    '/statement/rules/:id',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, body: setBankRuleStatusBody, response: { 200: bankRuleResponse } },
    },
    controller.setRuleStatus,
  );

  app.delete(
    '/statement/rules/:id',
    {
      config: { requiredPermission: 'statement.edit' },
      preValidation: controller.companyGuard,
      schema: { tags: ['statement'], params: idParams, response: { 200: bankRuleResponse } },
    },
    controller.removeRule,
  );
};
