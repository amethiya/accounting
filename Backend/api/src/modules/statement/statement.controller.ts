import { idempotencyKeyHeader } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import { fileTooLarge } from './statement.errors.js';
import * as exportService from './statement.export.service.js';
import * as partiesService from './statement.parties.service.js';
import * as postingService from './statement.posting.service.js';
import * as reviewService from './statement.review.service.js';
import * as rulesService from './statement.rules.service.js';
import type {
  AssignTxnsBody,
  CreateMastersPartyBody,
  CreateStatementPartyBody,
  StatementExportAllQuery,
  StatementExportQuery,
  IdParams,
  ListStatementPartiesQuery,
  ListStatementTxnsQuery,
  ListStatementUploadsQuery,
  MergeStatementPartyBody,
  SettleLedgerBody,
  PostPreviewBody,
  PostTxnsBody,
  PreviewBankRuleBody,
  SaveBankRuleBody,
  SetBankRuleStatusBody,
  RetryStatementUploadBody,
  StatementSummaryQuery,
  SubmitColumnMappingBody,
  UnassignTxnsBody,
  UnpostTxnsBody,
  UpdateStatementPartyBody,
  UpdateStatementTxnBody,
} from './statement.schema.js';
import * as service from './statement.service.js';
import type { Actor } from './statement.types.js';
import { type AuthContext, type TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { uploadName } from '../../common/upload-name.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as rbacService from '../rbac/rbac.service.js';

/**
 * HTTP translation only (HANDOFF §3.1). Every business rule lives in
 * `statement.service.ts`. `requireCompanyScope` and `actorFrom` are copies of
 * the masters controller's pair, deliberately not imported from it.
 */

export interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
  companyId: string;
}

/**
 * The company guard — a platform-scoped caller with no `X-Company-Id` must
 * never reach a statement query through `app_is_platform_scope()`. Wired as a
 * `preValidation` hook on every route (so a malformed body or multipart from
 * a company-less caller still gets `403 COMPANY_REQUIRED`, never `400`) and
 * called again by every handler to obtain the typed context.
 */
export function requireCompanyScope(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  if (request.tenancy.companyId === null) {
    throw new AppError('TENANCY_COMPANY_REQUIRED');
  }
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy, companyId: request.tenancy.companyId };
}

export function actorFrom(request: FastifyRequest): Actor {
  return {
    ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
    ip: request.ip,
    requestId: request.id,
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  requireCompanyScope(request);
}


/**
 * `POST /statement/uploads`. Text fields must come BEFORE the file part; the
 * file is streamed straight into the service, never buffered here.
 */
export async function uploadStatement(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  if (!request.isMultipart()) {
    throw new AppError('STATEMENT_UPLOAD_MULTIPART_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  }

  const fields: Record<string, string> = {};
  let outcome: Awaited<ReturnType<typeof service.uploadStatement>> | null = null;
  let sawFile = false;

  try {
    for await (const part of request.parts()) {
      if (part.type === 'field') {
        if (sawFile) {
          throw new AppError('STATEMENT_UPLOAD_FIELDS_AFTER_FILE', undefined, {
            fieldIssues: { [part.fieldname]: [{ code: 'NOT_ALLOWED' }] },
          });
        }
        if (typeof part.value === 'string') fields[part.fieldname] = part.value;
        continue;
      }
      if (part.fieldname !== 'file' || sawFile) {
        part.file.resume();
        throw new AppError('STATEMENT_UPLOAD_FILE_COUNT_INVALID', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
      }
      sawFile = true;
      const stream = part.file;
      try {
        outcome = await service.uploadStatement(ctx.pg, ctx.companyId, actorFrom(request), fields, {
          filename: uploadName(request, part.filename),
          stream,
          isTruncated: () => (stream as typeof stream & { truncated?: boolean }).truncated === true,
        });
      } finally {
        // Drain whatever the service did not read so the connection is not left hanging.
        stream.resume();
      }
    }
  } catch (error) {
    // The service succeeded but something later in the request failed: the
    // request transaction rolls back, so the stored file and job must go too.
    if (outcome !== null) await service.abandonUpload(outcome);
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw fileTooLarge();
    if (typeof code === 'string' && code.startsWith('FST_')) {
      throw new AppError('STATEMENT_UPLOAD_MULTIPART_MALFORMED', undefined, {
        fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] },
        cause: error,
      });
    }
    throw error;
  }

  if (!sawFile || outcome === null) {
    throw new AppError('STATEMENT_UPLOAD_FILE_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  }
  await reply.status(HTTP_STATUS.ACCEPTED).send(outcome.accepted);
}

export async function listUploads(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const result = await service.listUploads(ctx.pg, ctx.companyId, request.query as ListStatementUploadsQuery);
  await reply.status(HTTP_STATUS.OK).send(result);
}

export async function getUpload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await service.getUpload(ctx.pg, ctx.companyId, id));
}

export async function submitMapping(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  const accepted = await service.submitColumnMapping(
    ctx.pg,
    ctx.companyId,
    actorFrom(request),
    id,
    request.body as SubmitColumnMappingBody,
  );
  await reply.status(HTTP_STATUS.ACCEPTED).send(accepted);
}

export async function retryUpload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  const accepted = await service.retryUpload(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as RetryStatementUploadBody);
  await reply.status(HTTP_STATUS.ACCEPTED).send(accepted);
}

export async function discardUpload(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await service.discardUpload(ctx.pg, ctx.companyId, actorFrom(request), id));
}

// ------------------------------------------------------------------- T-0403

/**
 * The secondary check for adding a party to Masters: `statement.edit` (the
 * route's key) must never become a back door around `masters.create`. Checked
 * against the same scope, before any write. The Redis-cached rbac service is
 * the only source; a missing key denies.
 */
async function requireMastersCreate(ctx: RequestCtx): Promise<void> {
  // T-0601 D4: the admitting assignment's set (`via`), not the bare company scope.
  const effective = await rbacService.getRequestPermissions(ctx.auth.userId, ctx.tenancy);
  if (!effective.includes('masters.create')) {
    throw new AppError(
      'STATEMENT_MASTERS_CREATE_FORBIDDEN',
      { permission: 'masters.create' },
      { fieldIssues: { mastersParty: [{ code: 'PERMISSION_REQUIRED' }] } },
    );
  }
}

export async function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { bankAccountId } = request.query as StatementSummaryQuery;
  await reply.status(HTTP_STATUS.OK).send(await reviewService.getSummary(ctx.pg, ctx.companyId, bankAccountId));
}

export async function listTxns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await reviewService.listTxns(ctx.pg, ctx.companyId, request.query as ListStatementTxnsQuery));
}

export async function getTxn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await reviewService.getTxn(ctx.pg, ctx.companyId, id));
}

export async function assignTxns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const body = request.body as AssignTxnsBody;
  if ((body.link ?? body.mastersParty)?.mode === 'create') await requireMastersCreate(ctx);
  await reply.status(HTTP_STATUS.OK).send(await reviewService.assignTxns(ctx.pg, ctx.companyId, actorFrom(request), body));
}

export async function unassignTxns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await reviewService.unassignTxns(ctx.pg, ctx.companyId, actorFrom(request), request.body as UnassignTxnsBody));
}

export async function updateTxn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await reviewService.updateTxnSide(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as UpdateStatementTxnBody));
}

export async function clearDuplicate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await reviewService.clearDuplicate(ctx.pg, ctx.companyId, actorFrom(request), id));
}

export async function listParties(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await partiesService.listParties(ctx.pg, ctx.companyId, request.query as ListStatementPartiesQuery));
}

export async function getParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await partiesService.getParty(ctx.pg, ctx.companyId, id));
}

export async function createParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.CREATED).send(await partiesService.createParty(ctx.pg, ctx.companyId, actorFrom(request), request.body as CreateStatementPartyBody));
}

export async function updateParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await partiesService.updateParty(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as UpdateStatementPartyBody));
}

export async function createMastersParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await requireMastersCreate(ctx);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.CREATED).send(await partiesService.createMastersParty(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as CreateMastersPartyBody));
}

export async function mergeParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await partiesService.mergeParty(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as MergeStatementPartyBody));
}

export async function settleLedger(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await reply.status(HTTP_STATUS.OK).send(await partiesService.settleLedger(ctx.pg, ctx.companyId, actorFrom(request), id, request.body as SettleLedgerBody));
}

// ------------------------------------------------------------------- T-0404

async function sendExport(reply: FastifyReply, file: exportService.ExportFile): Promise<void> {
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .send(file.body);
}

export async function exportParty(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  const { id } = request.params as IdParams;
  await sendExport(reply, await exportService.exportParty(ctx.pg, ctx.companyId, actorFrom(request), ctx.tenancy, id, request.query as StatementExportQuery));
}

export async function exportAllParties(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await sendExport(reply, await exportService.exportAllParties(ctx.pg, ctx.companyId, actorFrom(request), ctx.tenancy, request.query as StatementExportAllQuery));
}

// ------------------------------------------------------------------- T-0803

/**
 * D6: posting writes the books and unposting voids them, so the route's
 * `statement.approve` is not enough on its own. The secondary key is resolved
 * against the admitting assignment's set (T-0601 D4), fail-closed.
 */
async function requireKey(ctx: RequestCtx, key: PermissionKey): Promise<void> {
  const effective = await rbacService.getRequestPermissions(ctx.auth.userId, ctx.tenancy);
  if (!effective.includes(key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
}

function idempotencyKeyOf(request: FastifyRequest): string {
  const raw = request.headers['idempotency-key'];
  const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
  if (!parsed.success) {
    throw new AppError('ACCOUNTING_IDEMPOTENCY_KEY_REQUIRED', undefined, {
      fieldIssues: { 'idempotency-key': [{ code: raw === undefined ? 'REQUIRED' : 'FORMAT_INVALID' }] },
    });
  }
  return parsed.data;
}

export async function previewPost(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await requireKey(ctx, 'accounting.create');
  await reply.status(HTTP_STATUS.OK).send(await postingService.previewPost(ctx.pg, ctx.companyId, actorFrom(request), request.body as PostPreviewBody, ctx.tenancy.via));
}

export async function postTxns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await requireKey(ctx, 'accounting.create');
  const key = idempotencyKeyOf(request);
  await reply.status(HTTP_STATUS.OK).send(await postingService.postTxns(ctx.pg, ctx.companyId, actorFrom(request), key, request.body as PostTxnsBody, ctx.tenancy.via));
}

export async function unpostTxns(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await requireKey(ctx, 'accounting.delete');
  await reply.status(HTTP_STATUS.OK).send(await postingService.unpostTxns(ctx.pg, ctx.companyId, actorFrom(request), request.body as UnpostTxnsBody, ctx.tenancy.via));
}

// ------------------------------------------------------------------- T-5501 bank rules

export async function listRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.listRules(ctx.pg, ctx.companyId));
}

export async function createRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.CREATED).send(await rulesService.createRule(ctx.pg, ctx.companyId, actorFrom(request), request.body as SaveBankRuleBody));
}

export async function previewRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.previewRule(ctx.pg, ctx.companyId, request.body as PreviewBankRuleBody));
}

export async function applyRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.applyRules(ctx.pg, ctx.companyId, actorFrom(request)));
}

export async function updateRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.updateRule(ctx.pg, ctx.companyId, actorFrom(request), (request.params as IdParams).id, request.body as SaveBankRuleBody));
}

export async function setRuleStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.setStatus(ctx.pg, ctx.companyId, actorFrom(request), (request.params as IdParams).id, (request.body as SetBankRuleStatusBody).status));
}

export async function removeRule(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = requireCompanyScope(request);
  await reply.status(HTTP_STATUS.OK).send(await rulesService.removeRule(ctx.pg, ctx.companyId, actorFrom(request), (request.params as IdParams).id));
}
