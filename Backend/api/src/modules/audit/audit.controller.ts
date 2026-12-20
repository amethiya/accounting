import type { AuditExportRequest, AuditFacetsQuery, AuditListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import { exportAudit } from './audit.export.service.js';
import { getAuditEntry, getAuditFacets, listAudit } from './audit.service.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';

/** Translates HTTP to the service and back. No decisions are made here. */

/**
 * Every non-public route runs inside the tenancy plugin's transaction; if it is missing, the request is not
 * correctly scoped and must not read.
 */
function scopeOf(request: FastifyRequest): { client: PoolClient; tenancy: TenancyContext } {
  if (!request.pg || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: request.pg, tenancy: request.tenancy };
}

export async function listAuditHandler(request: FastifyRequest<{ Querystring: AuditListQuery }>, _reply: FastifyReply) {
  const { client, tenancy } = scopeOf(request);
  return listAudit(client, tenancy, request.query);
}

export async function auditFacetsHandler(request: FastifyRequest<{ Querystring: AuditFacetsQuery }>, _reply: FastifyReply) {
  const { client, tenancy } = scopeOf(request);
  return getAuditFacets(client, tenancy, request.query);
}

export async function auditDetailHandler(request: FastifyRequest<{ Params: { id: string } }>, _reply: FastifyReply) {
  const { client, tenancy } = scopeOf(request);
  return getAuditEntry(client, tenancy, request.params.id);
}

export async function exportAuditHandler(request: FastifyRequest<{ Body: AuditExportRequest }>, reply: FastifyReply) {
  const { client, tenancy } = scopeOf(request);
  if (!request.auth) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const file = await exportAudit(
    client,
    tenancy,
    { userId: request.auth.userId, ip: request.ip, requestId: request.id },
    request.body,
    request.headers['accept-language'],
  );
  return reply
    .status(200)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .header('Access-Control-Expose-Headers', 'Content-Disposition')
    .send(file.body);
}
