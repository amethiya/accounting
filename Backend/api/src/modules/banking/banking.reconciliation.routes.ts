import {
  autoMatchBody,
  autoMatchPreviewBody,
  autoMatchResponse,
  manualMatchBody,
  reconMatch,
  reconMatchParams,
  undoMatchBody,
  bankingWriteResponse,
  reconAccountsResponse,
  reconBankAccountParams,
  reconBrsQuery,
  reconProposalResponse,
  reconStatementLineParams,
  reconWorkspace,
  reconWorkspaceQuery,
  statementLineEntryBody,
  brsStatement,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './banking.reconciliation.controller.js';
import { companyGuard } from './banking.settlements.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Banking sub-plugin for reconciliation and the BRS (T-1607), full `/banking/reconciliation/...` paths. The static
 * `reconciliation` segment wins over the `/banking/:type` document routes. Every `requiredPermission` is written out
 * literally. No route takes a company id from the client.
 *
 * The reconcile actions (preview and confirm of the auto-match, manual and bank-date matches, undo) carry `banking.edit`; the
 * service also requires `statement.approve` against the admitting permission set (T-1607 D10, Q-BNK-01 A, built on the
 * recommendation).
 */
export const bankingReconciliationRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['banking'];
  const preValidation = companyGuard;
  const params = reconBankAccountParams;

  app.get('/banking/reconciliation/accounts', { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, response: { 200: reconAccountsResponse } } }, controller.accounts);
  app.get(
    '/banking/reconciliation/:bankAccountId',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params, querystring: reconWorkspaceQuery, response: { 200: reconWorkspace } } },
    controller.workspace,
  );
  app.get(
    '/banking/reconciliation/:bankAccountId/brs',
    { config: { requiredPermission: 'banking.view' }, preValidation, schema: { tags, params, querystring: reconBrsQuery, response: { 200: brsStatement } } },
    controller.brs,
  );
  app.post(
    '/banking/reconciliation/:bankAccountId/auto-match/preview',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params, body: autoMatchPreviewBody, response: { 200: reconProposalResponse } } },
    controller.autoMatchPreview,
  );
  app.post(
    '/banking/reconciliation/:bankAccountId/auto-match',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params, body: autoMatchBody, response: { 200: autoMatchResponse } } },
    controller.autoMatchConfirm,
  );
  app.post(
    '/banking/reconciliation/:bankAccountId/matches',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params, body: manualMatchBody, response: { 201: z.object({ match: reconMatch }) } } },
    controller.createMatch,
  );
  app.post(
    '/banking/reconciliation/:bankAccountId/matches/:matchId/undo',
    { config: { requiredPermission: 'banking.edit' }, preValidation, schema: { tags, params: reconMatchParams, body: undoMatchBody, response: { 200: z.object({ match: reconMatch }) } } },
    controller.undoMatch,
  );
  app.post(
    '/banking/reconciliation/:bankAccountId/statement-lines/:txnId/entry',
    { config: { requiredPermission: 'banking.create' }, preValidation, schema: { tags, params: reconStatementLineParams, body: statementLineEntryBody, response: { 201: bankingWriteResponse } } },
    controller.entryFromLine,
  );
};
