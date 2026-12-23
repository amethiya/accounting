import type { PracticeClientBankAccounts, PracticeStatementUploadsQuery, PracticeStatementUploadsResponse } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './statement.practice.repository.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2621 / T-2622 - a firm's view of its clients' bank statements. Read-only: a file still goes in through the client's own
 * `POST /statement/uploads`, with that client's session, permission and plan checks.
 */
export interface PracticeStatementCtx {
  client: PoolClient;
  scope: repo.FirmScope;
}

export async function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext }): Promise<PracticeStatementCtx> {
  const { client, userId, tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const wide = await tenancyService.hasFirmWideReach(client, userId, tenancy.scopeId);
  return { client, scope: { firmId: tenancy.scopeId, userId, staffOnly: !wide } };
}

export async function stateByClient(ctx: PracticeStatementCtx): Promise<Map<string, repo.StatementStateRow>> {
  return new Map((await repo.stateByClient(ctx.client, ctx.scope)).map((r) => [r.companyId, r]));
}

export async function bankAccounts(ctx: PracticeStatementCtx): Promise<PracticeClientBankAccounts> {
  return { clients: await repo.accountsByClient(ctx.client, ctx.scope) };
}

export async function uploads(ctx: PracticeStatementCtx, q: PracticeStatementUploadsQuery): Promise<PracticeStatementUploadsResponse> {
  const { rows, total } = await repo.listUploads(ctx.client, ctx.scope, { page: q.page, pageSize: q.pageSize, ...(q.show ? { show: q.show } : {}) });
  return {
    data: rows.map((r) => ({
      id: r.id,
      company: { id: r.company_id, name: r.company_name },
      bankAccountName: r.bank_account_name,
      filename: r.filename,
      status: r.status,
      failureCode: r.failure_code,
      accountMismatch: r.account_mismatch,
      periodFrom: r.period_from,
      periodTo: r.period_to,
      rowCount: r.row_count,
      uploadedByName: r.uploaded_by_name,
      createdAt: r.created_at.toISOString(),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}
