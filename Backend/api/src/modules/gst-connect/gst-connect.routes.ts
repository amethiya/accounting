import { gstConnectKeyBody, gstConnectSettingsBody, gstConnectStatus, gstConnectSwitchBody, gstConnectTestResult, gstConnectView, type GstConnectSwitchBody } from '@books/shared';
import type { FastifyRequest } from 'fastify';

import * as service from './gst-connect.service.js';
import { AppError } from '../../common/errors.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard } from '../../common/module-kit.js';

/** T-7101: the connection to the GST company. The account is the platform's; a company only says whether it uses it. */
const tags = ['gst'];

export const gstConnectRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/gst/connection', { config: { requiredPermission: 'einvoice.view' }, preValidation: companyGuard, schema: { tags, response: { 200: gstConnectStatus } } }, action((ctx) => service.status(ctx)));
  app.put('/gst/connection', { config: { requiredPermission: 'einvoice.edit' }, preValidation: companyGuard, schema: { tags, body: gstConnectSwitchBody, response: { 200: gstConnectStatus } } }, action<unknown, unknown, GstConnectSwitchBody>((ctx, { body }) => service.switchCompany(ctx, body)));
};

async function platformGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}
const ctxOf = (request: FastifyRequest): service.ConnectAdminCtx => ({ client: request.pg!, actor: { userId: request.auth!.userId, ip: request.ip, requestId: request.id } });

export const gstConnectAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  const view = { config: { requiredPermission: 'settings.view' as const }, preValidation: platformGuard };
  const edit = { config: { requiredPermission: 'settings.edit' as const }, preValidation: platformGuard };
  const response = { 200: gstConnectView };
  const base = '/admin/gst-connection';

  app.get(base, { ...view, schema: { tags, summary: 'The GST company and its account', response } }, async (request) => service.getSettings(ctxOf(request)));
  app.put(base, { ...edit, schema: { tags, summary: 'Choose the GST company', body: gstConnectSettingsBody, response } }, async (request) => service.saveSettings(ctxOf(request), request.body));
  app.put(`${base}/key`, { ...edit, schema: { tags, summary: 'Enter the key', body: gstConnectKeyBody, response } }, async (request) => service.setKey(ctxOf(request), request.body.key));
  app.delete(`${base}/key`, { ...edit, schema: { tags, summary: 'Remove the key', response } }, async (request) => service.removeKey(ctxOf(request)));
  app.put(`${base}/switch`, { ...edit, schema: { tags, summary: 'Switch it on or off for everyone', body: gstConnectSwitchBody, response } }, async (request) => service.setOn(ctxOf(request), request.body.on));
  app.post(`${base}/test`, { config: { ...edit.config, rateLimit: { max: 10, timeWindow: '1 minute' } }, preValidation: platformGuard, schema: { tags, summary: 'Try the account', response: { 200: gstConnectTestResult } } }, async (request) => service.test(ctxOf(request)));
};
