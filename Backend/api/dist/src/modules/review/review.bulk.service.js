import { REVIEW_BULK_MAX_ITEMS } from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
import * as repo from './review.repository.js';
import { approveOne, buildReviewCtx } from './review.service.js';
import { afterCommitMark, afterCommitRollbackTo } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
export { buildReviewCtx };
/**
 * T-1004 — bulk approve inside ONE company (D1). Everything runs in the
 * caller's request transaction (commit-before-response): each document is
 * approved through the very same path as a single approve (`approveOne`), in
 * its own SAVEPOINT, so one document's failure undoes only that document (D2).
 * A non-AppError aborts the whole request (500) and nothing commits.
 *
 * Lock order: the idempotency-key lock, then every listed document's advisory
 * lock in ascending item id (T-1001 D11), BEFORE any counter or voucher row is
 * touched. A concurrent single approve takes the same document lock first, so
 * the two can never deadlock on a number-series counter.
 */
const SAVEPOINT = 'review_bulk_item';
/** Stable JSON: object keys sorted, so the same body always hashes the same. */
function canonical(value) {
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    if (value !== null && typeof value === 'object') {
        const entries = Object.entries(value)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}
/** An approval-blocked wrapper reports the wrapped reason (D3); everything else reports itself. */
function failureOf(err) {
    if ((err.reason === 'REVIEW_APPROVAL_BLOCKED' || err.reason === 'REVIEW_SUBMIT_BLOCKED') && err.params) {
        const { reason, ...rest } = err.params;
        if (typeof reason === 'string')
            return { reason, ...(Object.keys(rest).length > 0 ? { params: rest } : {}) };
    }
    return { reason: err.reason, ...(err.params ? { params: err.params } : {}) };
}
export async function bulkApprove(ctx, idempotencyKey, body) {
    if (body.items.length > REVIEW_BULK_MAX_ITEMS)
        throw new AppError('REVIEW_BULK_TOO_MANY', { max: REVIEW_BULK_MAX_ITEMS });
    if (body.confirmed !== true)
        throw new AppError('REVIEW_NOT_CONFIRMED');
    const client = ctx.client;
    const userId = ctx.actor.userId;
    const requestHash = createHash('sha256')
        .update(canonical({
        userId,
        items: body.items,
        expected: { count: body.expected.count, totalAmount: new Decimal(body.expected.totalAmount).toFixed(2) },
    }))
        .digest('hex');
    // Serialise same-key requests so the second sees the first's committed run (HANDOFF §6.5).
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`review-bulk-idem:${ctx.companyId}:${idempotencyKey}`]);
    const existing = await repo.findBulkRunByKey(client, ctx.companyId, idempotencyKey);
    if (existing) {
        if (existing.requestHash !== requestHash || existing.createdBy !== userId)
            throw new AppError('REVIEW_IDEMPOTENCY_MISMATCH');
        return existing.result;
    }
    // Lock every listed document up front, ascending (see the header), then read what was listed.
    const probes = await repo.findBulkProbes(client, ctx.companyId, body.items.map((i) => i.id));
    for (const p of probes)
        await repo.lockDocument(client, ctx.companyId, p.documentType, p.documentId);
    // D4: what is approved is what was confirmed (count and total here, content by the per-item version).
    const total = probes.reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
    const changed = probes.length !== body.expected.count ? 'count' : !total.eq(body.expected.totalAmount) ? 'total' : null;
    if (changed !== null)
        throw new AppError('REVIEW_BULK_SELECTION_CHANGED', { changed });
    const outcomes = new Map();
    const approvedAmounts = [];
    const vouchers = [];
    const ordered = [...body.items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const entry of ordered) {
        const mark = afterCommitMark(client);
        await client.query(`SAVEPOINT ${SAVEPOINT}`);
        try {
            const res = await approveOne(ctx, entry.id, { expectedVersion: entry.expectedVersion, confirmed: true }, { skipWarnings: true });
            await client.query(`RELEASE SAVEPOINT ${SAVEPOINT}`);
            approvedAmounts.push(res.item.amount);
            if (res.voucher?.number)
                vouchers.push(res.voucher.number);
            outcomes.set(entry.id, {
                id: entry.id,
                outcome: 'approved',
                ...(res.voucher ? { voucher: res.voucher } : {}),
                version: res.item.version,
            });
        }
        catch (err) {
            if (!(err instanceof AppError))
                throw err;
            await client.query(`ROLLBACK TO SAVEPOINT ${SAVEPOINT}`);
            afterCommitRollbackTo(client, mark);
            if (err.reason === 'REVIEW_BULK_HAS_WARNINGS') {
                outcomes.set(entry.id, { id: entry.id, outcome: 'skipped', reason: err.reason, ...(err.params ? { params: err.params } : {}) });
            }
            else {
                outcomes.set(entry.id, { id: entry.id, outcome: 'failed', ...failureOf(err) });
            }
        }
    }
    const results = body.items.map((i) => outcomes.get(i.id));
    const result = {
        results,
        totals: {
            approved: { count: approvedAmounts.length, totalAmount: approvedAmounts.reduce((s, a) => s.plus(a), new Decimal(0)).toFixed(2) },
            failed: results.filter((r) => r.outcome === 'failed').length,
            skipped: results.filter((r) => r.outcome === 'skipped').length,
        },
    };
    const runId = await repo.insertBulkRun(client, {
        companyId: ctx.companyId,
        key: idempotencyKey,
        requestHash,
        itemCount: body.items.length,
        approvedCount: approvedAmounts.length,
        result,
        createdBy: userId,
    });
    await recordOn(client, {
        action: AUDIT_ACTIONS.REVIEW_BULK_APPROVED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'review_bulk_run',
        entityId: runId,
        summary: {
            items: body.items.length,
            approved: result.totals.approved.count,
            failed: result.totals.failed,
            skipped: result.totals.skipped,
            totalAmount: result.totals.approved.totalAmount,
            firstVoucher: vouchers[0] ?? null,
            lastVoucher: vouchers[vouchers.length - 1] ?? null,
        },
    }, { userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId });
    return result;
}
//# sourceMappingURL=review.bulk.service.js.map