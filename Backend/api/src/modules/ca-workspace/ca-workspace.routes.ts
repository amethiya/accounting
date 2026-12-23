import {
  practiceClientBankAccounts,
  practiceClientSummaryQuery,
  practiceClientSummaryResponse,
  practiceStatementUploadsQuery,
  practiceStatementUploadsResponse,
} from '@books/shared';

import * as c from './ca-workspace.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * CA Workspace (M18), under `/api/v1/practice/clients`, `X-Scope: ca_firm:<id>` required. All read-only: sending a statement
 * and exporting a client's books use the client's own routes with its `X-Company-Id`, so its checks and audit log apply.
 */
export const caWorkspaceRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['practice'];
  const preValidation = c.firmGuard;
  app.get(
    '/practice/clients/summary',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, summary: 'Every client with the state of all its work', querystring: practiceClientSummaryQuery, response: { 200: practiceClientSummaryResponse } } },
    c.summary,
  );
  app.get(
    '/practice/clients/bank-accounts',
    { config: { requiredPermission: 'statement.create' }, preValidation, schema: { tags, summary: 'Where a bank statement can go', response: { 200: practiceClientBankAccounts } } },
    c.bankAccounts,
  );
  app.get(
    '/practice/clients/statement-uploads',
    { config: { requiredPermission: 'statement.view' }, preValidation, schema: { tags, summary: "Bank statements sent to the firm's clients", querystring: practiceStatementUploadsQuery, response: { 200: practiceStatementUploadsResponse } } },
    c.statementUploads,
  );
};
