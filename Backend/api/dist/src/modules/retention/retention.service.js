import { stat } from 'node:fs/promises';
import * as repo from './retention.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { BOOKS_RETENTION_YEARS, FILE_PURGE_AFTER_DAYS, FILE_PURGE_BATCH } from '../../config/retention.js';
import { removeStorageKey, resolveStorageKey } from '../../lib/file-storage.js';
import { auditWriter } from '../audit/audit.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
/**
 * T-4205 D3/D5/D6: the uploaded-file purge and the platform overview. The purge deletes FILE BYTES only (Q-FU-03 A):
 * rows, extracted data and audit history stay, stamped `file_purged_at`. A missing file counts as purged. One run at
 * a time (session advisory lock); each batch commits on its own so a crash leaves at most one batch to redo.
 */
/** Arbitrary fixed key for the run lock (T-4205 + 01). */
const ADVISORY_KEY = 420501;
const AUDIT_ID_CAP = 100;
const KINDS = ['statement', 'receipt', 'attachment'];
async function inTransaction(client, work) {
    await client.query('BEGIN');
    try {
        await tenancyService.openJobPlatformSession(client);
        const result = await work();
        await client.query('COMMIT');
        return result;
    }
    catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    }
}
const newTally = () => ({ statement: [], receipt: [], attachment: [], counts: { statement: 0, receipt: 0, attachment: 0 } });
async function fileSize(key) {
    try {
        return (await stat(resolveStorageKey(key))).size;
    }
    catch {
        return 0;
    }
}
/** Returns null when another run holds the lock. */
export async function runPurge(pool, trigger) {
    const client = await pool.connect();
    let locked = false;
    try {
        locked = await repo.tryAdvisoryLock(client, ADVISORY_KEY);
        if (!locked)
            return null;
        const runId = await inTransaction(client, () => repo.insertRun(client, trigger));
        const totals = { statementFiles: 0, receiptFiles: 0, attachmentFiles: 0, bytesFreed: 0, errors: 0 };
        const perCompany = new Map();
        let errorSample = null;
        let failed = false;
        try {
            for (const kind of KINDS) {
                for (;;) {
                    const stamped = await inTransaction(client, async () => {
                        const batch = await repo.lockCandidates(client, kind, FILE_PURGE_AFTER_DAYS, FILE_PURGE_BATCH);
                        let done = 0;
                        for (const c of batch) {
                            try {
                                const size = await fileSize(c.storageKey);
                                await removeStorageKey(c.storageKey);
                                await repo.stampPurged(client, kind, c.id);
                                done += 1;
                                totals.bytesFreed += size;
                                const tally = perCompany.get(c.companyId) ?? newTally();
                                perCompany.set(c.companyId, tally);
                                tally.counts[kind] += 1;
                                if (tally[kind].length < AUDIT_ID_CAP)
                                    tally[kind].push(c.id);
                            }
                            catch (err) {
                                totals.errors += 1;
                                errorSample ??= `${kind} ${c.id}: ${err instanceof Error ? err.name : 'error'}`.slice(0, 500);
                            }
                        }
                        return done;
                    });
                    if (kind === 'statement')
                        totals.statementFiles += stamped;
                    else if (kind === 'receipt')
                        totals.receiptFiles += stamped;
                    else
                        totals.attachmentFiles += stamped;
                    // A batch that purged nothing means only failing rows remain: stop instead of re-reading them forever.
                    if (stamped === 0)
                        break;
                }
            }
            // One audit row per company affected, written once the files are gone.
            await inTransaction(client, async () => {
                for (const [companyId, t] of perCompany) {
                    await auditWriter.recordOn(client, {
                        action: AUDIT_ACTIONS.FILE_RETENTION_PURGED,
                        scopeType: 'company',
                        scopeId: companyId,
                        companyId,
                        entityType: 'file_retention',
                        entityId: runId,
                        summary: {
                            statementFiles: t.counts.statement,
                            receiptFiles: t.counts.receipt,
                            attachmentFiles: t.counts.attachment,
                            statementIds: t.statement,
                            receiptIds: t.receipt,
                            attachmentIds: t.attachment,
                        },
                    });
                }
            });
        }
        catch (err) {
            failed = true;
            totals.errors += 1;
            errorSample = `${err instanceof Error ? err.name : 'error'}: ${err instanceof Error ? err.message : ''}`.slice(0, 500);
        }
        await inTransaction(client, () => repo.finishRun(client, runId, failed ? 'failed' : 'ok', totals, errorSample));
        return totals;
    }
    finally {
        if (locked)
            await repo.advisoryUnlock(client, ADVISORY_KEY).catch(() => undefined);
        client.release();
    }
}
/** The next 03:30 Asia/Kolkata (= 22:00 UTC, India has no daylight saving). */
export function nextScheduledRun(now) {
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 22, 0, 0));
    if (next.getTime() <= now.getTime())
        next.setUTCDate(next.getUTCDate() + 1);
    return next;
}
/** Read-only overview for the platform team. The caller's request client is already platform-scoped. */
export async function getOverview(client) {
    const [statementFiles, receiptFiles, attachmentFiles, recentRuns] = await Promise.all([
        repo.countDue(client, 'statement', FILE_PURGE_AFTER_DAYS),
        repo.countDue(client, 'receipt', FILE_PURGE_AFTER_DAYS),
        repo.countDue(client, 'attachment', FILE_PURGE_AFTER_DAYS),
        repo.listRuns(client, 10),
    ]);
    return {
        policy: { purgeAfterDays: FILE_PURGE_AFTER_DAYS, booksRetentionYears: BOOKS_RETENTION_YEARS },
        pending: { statementFiles, receiptFiles, attachmentFiles },
        lastRun: recentRuns[0] ?? null,
        recentRuns,
        nextRunAt: nextScheduledRun(new Date()).toISOString(),
    };
}
//# sourceMappingURL=retention.service.js.map