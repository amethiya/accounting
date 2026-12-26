import { auditLockBody, auditLockView, auditPasswordBody, auditUnlockBody, recordIdParams as params } from '@books/shared';
import type { AuditLockBody, AuditPasswordBody, AuditUnlockBody } from '@books/shared';

import * as locks from './accounting.audit-lock.service.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation } from '../../common/module-kit.js';

/** T-6506: the auditor's lock. `accounting.view` lets a person try; the audit password decides (see the service). */
export const accountingAuditLockRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['accounting'];
  const config = { requiredPermission: 'accounting.view' } as const;
  const response = { 200: auditLockView };
  app.get('/accounting/audit-lock', { config, preValidation, schema: { tags, response } }, action((ctx) => locks.get(ctx)));
  app.put('/accounting/audit-lock/password', { config, preValidation, schema: { tags, body: auditPasswordBody, response } }, action<unknown, unknown, AuditPasswordBody>((ctx, { body }) => locks.setPassword(ctx, body)));
  app.delete('/accounting/audit-lock/password', { config: { requiredPermission: 'accounting.approve' }, preValidation, schema: { tags, response } }, action((ctx) => locks.resetPassword(ctx)));
  app.post('/accounting/audit-lock/locks', { config, preValidation, schema: { tags, body: auditLockBody, response } }, action<unknown, unknown, AuditLockBody>((ctx, { body }) => locks.lock(ctx, body)));
  app.post('/accounting/audit-lock/locks/:id/release', { config, preValidation, schema: { tags, params, body: auditUnlockBody, response } }, action<{ id: string }, unknown, AuditUnlockBody>((ctx, { params: p, body }) => locks.unlock(ctx, p.id, body)));
};
