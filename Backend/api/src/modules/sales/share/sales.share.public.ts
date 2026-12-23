import type { SharedInvoice } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './sales.share.repository.js';
import type { TenancyContext } from '../../../common/context.js';
import { AppError } from '../../../common/errors.js';
import { pool } from '../../../db/client.js';
import { redisConnection } from '../../../jobs/queues.js';
import { hashToken } from '../../../lib/tokens.js';
import * as settingsService from '../../settings/settings.service.js';
import * as profileService from '../../tenancy/tenancy.profile.service.js';
import { describeScope } from '../../tenancy/tenancy.service.js';
import { setSessionVars } from '../../tenancy/tenancy.session.js';
import { drawSalesDocument, prepareSalesDocument, type SalesPdfResult } from '../pdf/sales.pdf.service.js';
import * as documents from '../sales.documents.repository.js';
import { amountDueOf, scanToPayOf } from '../sales.scan-to-pay.js';
import type { SalesCtx } from '../sales.types.js';

/**
 * M23, the customer's side of a shared invoice: no login, one invoice, read only. There is no `request.pg`, so each call
 * runs in its own transaction: a platform session only to find the link by its hash, then narrowed to that link's company
 * before anything else is read, so the company's own RLS applies. The context carries no permissions, so nothing that a
 * permission unlocks (the voucher preview, for one) is ever read.
 *
 * An unknown, expired or switched-off link, a discarded document and a closed company are ONE reason
 * (`SALES_SHARE_INVALID`), so the answer never says which. The token and its hash are never logged.
 */

const ATTEMPTS_PER_MINUTE = 20;

/** Increments the counter and sets its TTL on first use in one atomic step, so a key can never be left without a TTL. */
const INCR_WITH_TTL_LUA = `local c = redis.call('INCR', KEYS[1])
if c == 1 or redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return c`;

/** Second limiter next to the routes' per-IP one: a link that got around cannot be hammered from many addresses. */
async function limitByToken(tokenHash: string): Promise<void> {
  const count = Number(await redisConnection.eval(INCR_WITH_TTL_LUA, 1, `rl:sales-share:${tokenHash}`, 60));
  if (count > ATTEMPTS_PER_MINUTE) throw new AppError('SALES_SHARE_RATE_LIMITED');
}

interface SharedCtx {
  ctx: SalesCtx;
  tenancy: TenancyContext;
  share: repo.ShareRow;
  header: documents.HeaderRow;
}

async function inTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function withShare<T>(token: string, fn: (shared: SharedCtx) => Promise<T>): Promise<T> {
  const tokenHash = hashToken(token);
  await limitByToken(tokenHash);
  return inTransaction(async (client) => {
    await setSessionVars(client, { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
    const share = await repo.findUsableByHash(client, tokenHash);
    if (!share) throw new AppError('SALES_SHARE_INVALID');

    const { companyId } = share;
    await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    const company = await describeScope(client, { scopeType: 'company', scopeId: companyId });
    const header = await documents.findHeader(client, companyId, share.documentId);
    if (!company?.active || !header || header.docType !== 'sales_invoice' || header.number === null || header.status === 'discarded') {
      throw new AppError('SALES_SHARE_INVALID');
    }
    const via = { scopeType: 'company' as const, scopeId: companyId };
    return fn({
      ctx: { client, companyId, actor: { userId: share.createdBy }, via, permissions: new Set() },
      tenancy: { scopeType: 'company', scopeId: companyId, companyId, partnerId: null, caFirmId: null, via },
      share,
      header,
    });
  });
}

export async function lookup(token: string): Promise<SharedInvoice> {
  return withShare(token, async ({ ctx, tenancy, share, header }) => {
    const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
    const { upiId } = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
    const amountDue = await amountDueOf(ctx, { id: header.id, docType: header.docType, status: header.status, number: header.number, totals: { grandTotal: header.grandTotal } });
    const pay = await scanToPayOf({ upiId, payeeName: profile.legalName ?? profile.name, amount: amountDue, number: header.number });
    await repo.markViewed(ctx.client, ctx.companyId, share.id);
    return {
      companyName: profile.name,
      customerName: header.customerName,
      number: header.number!,
      date: header.date,
      dueDate: header.dueDate,
      grandTotal: header.grandTotal,
      amountDue,
      status: header.status === 'voided' ? 'cancelled' : new Decimal(amountDue).gt(0) ? 'due' : 'paid',
      upi: pay ? { upiId: pay.upiId, uri: pay.uri, qr: pay.qr } : null,
      expiresAt: share.expiresAt.toISOString(),
    };
  });
}

/** The invoice PDF. The database connection is given back before the PDF is drawn, so slow drawing cannot hold up the app. */
export async function pdf(token: string, log: { debug: (obj: object, msg: string) => void }): Promise<SalesPdfResult> {
  const prepared = await withShare(token, ({ ctx, tenancy, share }) => prepareSalesDocument(ctx, tenancy, 'sales_invoice', share.documentId, { copy: 'original' }));
  return drawSalesDocument(prepared, log);
}

/** The mail worker's check: the link must exist (its request committed) and still work. */
export async function shouldDeliverShare(companyId: string, shareId: string): Promise<boolean> {
  return inTransaction(async (client) => {
    await setSessionVars(client, { userId: null, scopeType: 'company', companyId, partnerId: null, caFirmId: null });
    return repo.isUsable(client, companyId, shareId);
  });
}
