import { WEBSITE_LEAD_RETENTION_MONTHS } from '@books/shared';
import type { WebsiteLead, WebsiteLeadCreate, WebsiteLeadListQuery, WebsiteLeadListResponse, WebsiteLeadStatus } from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import * as repo from './website-leads.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import { openJobPlatformSession } from '../tenancy/tenancy.service.js';

/**
 * T-5002: demo requests from the public website. A visitor can only add one; platform staff read them, move them along
 * and delete them. Audit entries name the request, never the visitor, so deleting a request really removes the person.
 */
export interface LeadsCtx {
  client: PoolClient;
  actor: { userId: string; ip: string; requestId: string };
}

function toLead(row: repo.LeadRow): WebsiteLead {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deleteAfter: row.deleteAfter.toISOString(),
  };
}

/** A request with the hidden field filled in came from a script: accept it politely and keep nothing. */
export async function submit(pool: Pool, lead: WebsiteLeadCreate): Promise<void> {
  if (lead.website) return;
  const client = await pool.connect();
  try {
    await repo.insert(client, randomUUID(), lead);
  } finally {
    client.release();
  }
}

export async function list(ctx: LeadsCtx, query: WebsiteLeadListQuery): Promise<WebsiteLeadListResponse> {
  const { page, pageSize } = query;
  const { rows, total } = await repo.list(
    ctx.client,
    { status: query.status, search: query.search, limit: pageSize, offset: (page - 1) * pageSize },
    WEBSITE_LEAD_RETENTION_MONTHS,
  );
  return { data: rows.map(toLead), page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

export async function changeStatus(ctx: LeadsCtx, id: string, status: WebsiteLeadStatus): Promise<WebsiteLead> {
  const from = await repo.lockStatus(ctx.client, id);
  if (from === null) throw new AppError('WEBSITE_LEAD_NOT_FOUND');
  const row = await repo.updateStatus(ctx.client, id, status, ctx.actor.userId, WEBSITE_LEAD_RETENTION_MONTHS);
  if (!row) throw new AppError('WEBSITE_LEAD_NOT_FOUND');
  if (from !== status) {
    await recordOn(
      ctx.client,
      { action: AUDIT_ACTIONS.WEBSITE_LEAD_STATUS_CHANGED, scopeType: 'platform', entityType: 'website_lead', entityId: id, summary: { from, to: status } },
      ctx.actor,
    );
  }
  return toLead(row);
}

export async function remove(ctx: LeadsCtx, id: string): Promise<void> {
  if (!(await repo.remove(ctx.client, id))) throw new AppError('WEBSITE_LEAD_NOT_FOUND');
  await recordOn(ctx.client, { action: AUDIT_ACTIONS.WEBSITE_LEAD_DELETED, scopeType: 'platform', entityType: 'website_lead', entityId: id }, ctx.actor);
}

/** The daily job: requests older than the retention period are deleted for good. */
export async function purgeExpired(pool: Pool): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await openJobPlatformSession(client);
    const removed = await repo.removeExpired(client, WEBSITE_LEAD_RETENTION_MONTHS);
    await client.query('COMMIT');
    return removed;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
