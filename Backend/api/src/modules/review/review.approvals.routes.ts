import { approvalRuleBody, approvalRuleIdParams, approvalRulesResponse, updateApprovalRuleBody } from '@books/shared';

import * as controller from './review.approvals.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** M20 — approval rules of the active company. Read with `settings.view`, change with `settings.edit`; every write answers the whole list. */
export const approvalRulesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['settings'];
  const preValidation = controller.companyGuard;

  app.get(
    '/settings/approval-rules',
    { config: { requiredPermission: 'settings.view' }, preValidation, schema: { tags, response: { 200: approvalRulesResponse } } },
    controller.list,
  );
  app.post(
    '/settings/approval-rules',
    { config: { requiredPermission: 'settings.edit', requiredFeature: 'feature.approval_levels' }, preValidation, schema: { tags, body: approvalRuleBody, response: { 201: approvalRulesResponse } } },
    controller.create,
  );
  app.put(
    '/settings/approval-rules/:id',
    {
      config: { requiredPermission: 'settings.edit', requiredFeature: 'feature.approval_levels' },
      preValidation,
      schema: { tags, params: approvalRuleIdParams, body: updateApprovalRuleBody, response: { 200: approvalRulesResponse } },
    },
    controller.update,
  );
  // In every plan: rules made earlier stay in force after a change of plan, so it must stay possible to remove one.
  app.delete(
    '/settings/approval-rules/:id',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, params: approvalRuleIdParams, response: { 200: approvalRulesResponse } },
    },
    controller.remove,
  );
};
