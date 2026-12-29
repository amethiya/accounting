import {
  EINVOICE_ANSWER_MAX_BYTES,
  einvoiceAnswerResult,
  einvoiceDetail,
  einvoiceDetailsBody,
  einvoiceFileQuery,
  einvoiceListQuery,
  einvoiceListResponse,
  einvoiceNumberBody,
  einvoiceSettingsBody,
  einvoiceSetup,
  governmentCancelBody,
  recordIdParams as params,
  type EinvoiceDetailsBody,
  type EinvoiceFileQuery,
  type EinvoiceListQuery,
  type EinvoiceNumberBody,
  type EinvoiceSettingsBody,
  type GovernmentCancelBody,
} from '@books/shared';
import type { FastifyRequest } from 'fastify';

import * as service from './einvoices.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';
import { action, companyGuard as preValidation, moduleCtx } from '../../common/module-kit.js';

/** The answer file, held in memory: it is read once and not kept. */
async function readFile(request: FastifyRequest): Promise<Buffer> {
  if (!request.isMultipart()) throw new AppError('STATEMENT_UPLOAD_MULTIPART_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  try {
    const file = await request.file({ limits: { fileSize: EINVOICE_ANSWER_MAX_BYTES, files: 1 } });
    const bytes = await file?.toBuffer();
    if (bytes?.length) return bytes;
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (code.startsWith('FST_')) throw new AppError('STATEMENT_UPLOAD_MULTIPART_MALFORMED', undefined, { fieldIssues: { file: [{ code: code === 'FST_REQ_FILE_TOO_LARGE' ? 'FILE_TOO_LARGE' : 'FORMAT_INVALID' }] }, cause: error });
    throw error;
  }
  throw new AppError('STATEMENT_UPLOAD_FILE_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
}

/** T-7102: e-invoices, under `/api/v1/gst/einvoices`. */
export const einvoicesRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const base = '/gst/einvoices';
  const view = { requiredPermission: 'einvoice.view' } as const;
  const edit = { requiredPermission: 'einvoice.edit' } as const;
  const response = { 200: einvoiceDetail };
  type P = { id: string };

  app.get(base, { config: view, preValidation, schema: { tags, querystring: einvoiceListQuery, response: { 200: einvoiceListResponse } } }, action<unknown, EinvoiceListQuery>((ctx, { query }) => service.list(ctx, query)));
  app.get(`${base}/setup`, { config: view, preValidation, schema: { tags, response: { 200: einvoiceSetup } } }, action((ctx) => service.setup(ctx)));
  app.put(`${base}/settings`, { config: edit, preValidation, schema: { tags, body: einvoiceSettingsBody, response: { 200: einvoiceSetup } } }, action<unknown, unknown, EinvoiceSettingsBody>((ctx, { body }) => service.saveSettings(ctx, body)));

  app.get(`${base}/documents/:id`, { config: view, preValidation, schema: { tags, params, response } }, action<P>((ctx, { params: p }) => service.detail(ctx, p.id)));
  app.put(`${base}/documents/:id`, { config: edit, preValidation, schema: { tags, params, body: einvoiceDetailsBody, response } }, action<P, unknown, EinvoiceDetailsBody>((ctx, { params: p, body }) => service.saveDetails(ctx, p.id, body)));
  app.post(`${base}/documents/:id/number`, { config: edit, preValidation, schema: { tags, params, body: einvoiceNumberBody, response } }, action<P, unknown, EinvoiceNumberBody>((ctx, { params: p, body }) => service.saveNumber(ctx, p.id, body)));
  app.post(`${base}/documents/:id/generate`, { config: edit, preValidation, schema: { tags, params, response } }, action<P>((ctx, { params: p }) => service.generate(ctx, p.id)));
  app.post(`${base}/documents/:id/cancel`, { config: { requiredPermission: 'einvoice.delete' }, preValidation, schema: { tags, params, body: governmentCancelBody, response } }, action<P, unknown, GovernmentCancelBody>((ctx, { params: p, body }) => service.cancel(ctx, p.id, body)));
  app.post(`${base}/answer`, { config: edit, preValidation, schema: { tags, consumes: ['multipart/form-data'], response: { 200: einvoiceAnswerResult } } }, async (request) => service.takeAnswer(await moduleCtx(request), await readFile(request)));

  // No response schema: the body is a file.
  app.get(`${base}/file`, { config: { requiredPermission: 'einvoice.export' }, preValidation, schema: { tags, querystring: einvoiceFileQuery } }, async (request, reply) => {
    const file = await service.makeFile(await moduleCtx(request), (request.query as EinvoiceFileQuery).ids);
    return reply
      .status(HTTP_STATUS.OK)
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${file.filename}"`)
      .header('Cache-Control', 'no-store')
      .header('Access-Control-Expose-Headers', 'Content-Disposition')
      .send(file.body);
  });
};
