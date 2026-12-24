import type { ReportKeyParams, ReportExportRequest, ReportPrintBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { callerOf, scoped } from './reports.controller.js';
import * as exportService from './reports.export.service.js';
import type { ExportFamily } from './reports.export.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-1702). The family comes from the route, never the client; the company from the session. */
export function send(reply: FastifyReply, file: exportService.ExportFile): FastifyReply {
  return reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `${file.disposition}; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .send(file.body);
}

export function makeExportHandler(family: ExportFamily) {
  return async function handler(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    const body = request.body as ReportExportRequest;
    const file = await exportService.exportReport(ctx, await callerOf(auth, tenancy), {
      family,
      action: 'export',
      key: (request.params as ReportKeyParams).key,
      format: body.format,
      params: body.params,
      confirmed: body.confirmed,
      acceptLanguage: request.headers['accept-language'],
      tenancy,
    });
    await send(reply, file);
  };
}

export function makePrintHandler(family: ExportFamily) {
  return async function handler(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    const body = request.body as ReportPrintBody;
    const file = await exportService.exportReport(ctx, await callerOf(auth, tenancy), {
      family,
      action: 'print',
      key: (request.params as ReportKeyParams).key,
      format: 'pdf',
      params: body.params,
      confirmed: undefined,
      acceptLanguage: request.headers['accept-language'],
      tenancy,
    });
    await send(reply, file);
  };
}

export function makeTableHandler(family: ExportFamily) {
  return async function handler(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { auth, tenancy, ctx } = scoped(request);
    const view = await exportService.viewReport(ctx, await callerOf(auth, tenancy), {
      family,
      key: (request.params as ReportKeyParams).key,
      params: (request.body as ReportPrintBody).params,
      acceptLanguage: request.headers['accept-language'],
    });
    await reply.status(HTTP_STATUS.OK).header('Cache-Control', 'no-store').send(view);
  };
}
