import type { BooksExportQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './exports.books.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** T-2103: HTTP translation only. The company always comes from the session. */
function exportCtx(request: FastifyRequest): service.ExportCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return { client: request.pg, companyId: request.tenancy.companyId, actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id } };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  exportCtx(request);
}

export async function books(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const file = await service.exportBooks(exportCtx(request), request.query as BooksExportQuery);
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Access-Control-Expose-Headers', 'Content-Disposition')
    .header('Cache-Control', 'no-store')
    .send(file.body);
}
