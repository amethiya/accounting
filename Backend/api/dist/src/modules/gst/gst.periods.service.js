import { GST_ARN_RE, GST_FIRST_PERIOD, GST_RETURN_REASON_MIN, GST_RETURN_TYPES, dueDateOf, gstPeriod, periodLabel, periodRange, } from '@books/shared';
import { gstPeriodInvalid } from './gst.errors.js';
import * as repo from './gst.periods.repository.js';
import * as snap from './gst.periods.snapshot.js';
import * as rulesRepo from './gst.rules.repository.js';
import { todayIst } from './gst.rules.service.js';
import { assertGstRegistered, assertValidPeriod, getSettings } from './gst.settings.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
/**
 * T-1908 - return period lifecycle (open -> prepared -> filed), drift and the per-company list (Q-GST-17 A). Filing is
 * recorded, never performed (Q-EXCL-01 A); the books are not locked by filing. Due days are effective-dated rules.
 */
const DRIFT_WINDOW_MONTHS = 18;
export function parseType(raw) {
    if (!GST_RETURN_TYPES.includes(raw))
        throw new AppError('GST_RETURN_TYPE_UNKNOWN');
    return raw;
}
/** Reading a period only needs a well-formed one on or after July 2017 (the list also shows future periods). */
export function assertKnownPeriod(period) {
    if (!gstPeriod.safeParse(period).success || periodRange(period).months[0] < GST_FIRST_PERIOD)
        throw gstPeriodInvalid();
}
export async function loadDueDays(ctx, asOf) {
    const rows = await rulesRepo.resolveAll(ctx.client, asOf);
    const out = {};
    for (const r of rows)
        if (r.key.endsWith('_monthly') || r.key.endsWith('_quarterly'))
            out[r.key] = Number(r.value);
    return out;
}
/** D6: the due date and whether it has passed (an unfiled return only). */
export function dueOf(returnType, period, status, days, today) {
    const range = periodRange(period);
    const key = `${returnType}_due_day_${range.kind === 'month' ? 'monthly' : 'quarterly'}`;
    const day = days[key];
    if (day === undefined)
        throw new AppError('GST_DUE_RULE_MISSING', { key });
    const date = dueDateOf(range.months[range.months.length - 1], day);
    return { date, overdue: status !== 'filed' && date < today };
}
function toView(returnType, period, row, days, today, driftCount) {
    const status = row?.status ?? 'open';
    return {
        returnType,
        period,
        label: periodLabel(period, 'en'),
        status,
        preparedAt: row?.preparedAt ?? null,
        preparedBy: row?.preparedBy ?? null,
        filedAt: row?.filedAt ?? null,
        filedBy: row?.filedBy ?? null,
        filedOn: row?.filedOn ?? null,
        arn: row?.arn ?? null,
        note: row?.note ?? null,
        setoffVoucherId: row?.setoffVoucherId ?? null,
        paymentVoucherId: row?.paymentVoucherId ?? null,
        due: dueOf(returnType, period, status, days, today),
        driftCount,
        version: row?.version ?? 0,
    };
}
const monthsBetween = (lastMonth, today) => (Number(today.slice(0, 4)) - Number(lastMonth.slice(0, 4))) * 12 + (Number(today.slice(5, 7)) - Number(lastMonth.slice(5, 7)));
// ------------------------------------------------------------------------------------------- drift
async function computeDrift(ctx, row) {
    const stored = (await repo.readSnapshot(ctx.client, ctx.companyId, row.id));
    if (!stored)
        throw new AppError('GST_RETURN_STATE_INVALID', { status: row.status });
    const current = await snap.buildSnapshot(ctx, row.returnType, row.period);
    return snap.diffSnapshots(stored, current, row.status);
}
export async function getDrift(ctx, typeRaw, period) {
    const returnType = parseType(typeRaw);
    assertKnownPeriod(period);
    const row = await repo.find(ctx.client, ctx.companyId, returnType, period);
    if (!row || row.status === 'open' || !row.hasSnapshot)
        throw new AppError('GST_RETURN_STATE_INVALID', { status: row?.status ?? 'open' });
    return computeDrift(ctx, row);
}
async function driftCountFor(ctx, row, today) {
    if (!row || row.status === 'open' || !row.hasSnapshot)
        return null;
    const last = periodRange(row.period).months.at(-1);
    if (monthsBetween(last, today) > DRIFT_WINDOW_MONTHS)
        return null;
    try {
        return snap.driftCountOf(await computeDrift(ctx, row));
    }
    catch (err) {
        if (err instanceof AppError)
            return null; // e.g. company no longer registered: no count rather than a failed list
        throw err;
    }
}
// ----------------------------------------------------------------------------------------- reads
export async function getPeriod(ctx, typeRaw, period) {
    const returnType = parseType(typeRaw);
    assertKnownPeriod(period);
    const today = todayIst();
    const [row, days] = await Promise.all([repo.find(ctx.client, ctx.companyId, returnType, period), loadDueDays(ctx, periodRange(period).to)]);
    return toView(returnType, period, row, days, today, await driftCountFor(ctx, row ?? undefined, today));
}
export async function listForFy(ctx, q) {
    await assertGstRegistered(ctx);
    const today = todayIst();
    const todayMonth = today.slice(0, 7);
    const fy = q.fy ?? (Number(todayMonth.slice(5)) >= 4 ? Number(todayMonth.slice(0, 4)) : Number(todayMonth.slice(0, 4)) - 1);
    const settings = await getSettings(ctx);
    const months = [];
    for (let i = 0; i < 12; i += 1) {
        const m = ((i + 3) % 12) + 1;
        months.push(`${m >= 4 ? fy : fy + 1}-${String(m).padStart(2, '0')}`);
    }
    const quarters = [1, 2, 3, 4].map((n) => `${fy}-Q${n}`);
    const rows = await repo.listForPeriods(ctx.client, ctx.companyId, [...months, ...quarters]);
    const primary = settings.returnFrequency === 'monthly' ? months : quarters;
    const extra = rows.map((r) => r.period).filter((p) => !primary.includes(p));
    const periods = [...new Set([...primary, ...extra])].sort((a, b) => {
        const ra = periodRange(a);
        const rb = periodRange(b);
        return ra.from.localeCompare(rb.from) || ra.kind.localeCompare(rb.kind);
    });
    const days = await loadDueDays(ctx, today);
    const out = [];
    for (const period of periods) {
        const find = (t) => rows.find((r) => r.period === period && r.returnType === t);
        const g1 = find('gstr1');
        const g3 = find('gstr3b');
        out.push({
            period,
            label: periodLabel(period, 'en'),
            gstr1: toView('gstr1', period, g1 ?? null, days, today, await driftCountFor(ctx, g1, today)),
            gstr3b: toView('gstr3b', period, g3 ?? null, days, today, await driftCountFor(ctx, g3, today)),
        });
    }
    return { fy, frequency: settings.returnFrequency, periods: out };
}
async function audit(ctx, action, id, summary) {
    await recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'gst_return_period', entityId: id, summary }, ctx.actor);
}
function normaliseArn(raw) {
    if (raw === undefined || raw === '')
        return null;
    const arn = raw.trim().toUpperCase();
    if (!GST_ARN_RE.test(arn))
        throw new AppError('GST_RETURN_ARN_INVALID');
    return arn;
}
function assertFiledOn(raw, period, today) {
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`)))
        throw new AppError('GST_RETURN_FILED_ON_INVALID');
    if (raw < periodRange(period).from || raw > today)
        throw new AppError('GST_RETURN_FILED_ON_INVALID');
    return raw;
}
const stateInvalid = (status) => new AppError('GST_RETURN_STATE_INVALID', { status });
export async function transition(ctx, action, typeRaw, period, body) {
    const returnType = parseType(typeRaw);
    assertValidPeriod(period);
    await assertGstRegistered(ctx);
    const today = todayIst();
    const { userId } = ctx.actor;
    const now = new Date();
    const row = await repo.find(ctx.client, ctx.companyId, returnType, period, true);
    if ((row?.version ?? 0) !== body.expectedVersion)
        throw new AppError('GST_RETURN_VERSION_CONFLICT');
    const status = row?.status ?? 'open';
    let write;
    let keepSnapshot = false;
    let event;
    let auditAction = AUDIT_ACTIONS.GST_RETURN_PREPARED;
    let auditSummary = { returnType, period };
    const blank = {
        status: 'open', snapshot: null, snapshotHash: null, preparedAt: null, preparedBy: null, filedAt: null, filedBy: null, filedOn: null, arn: null, note: row?.note ?? null,
    };
    if (action === 'prepare') {
        if (status === 'filed')
            throw stateInvalid(status);
        const body1 = await snap.buildSnapshot(ctx, returnType, period);
        snap.assertSnapshotSize(body1);
        const hash = snap.snapshotHash(body1);
        write = { ...blank, status: 'prepared', snapshot: body1, snapshotHash: hash, preparedAt: now, preparedBy: userId, note: body.note ?? row?.note ?? null };
        event = { action: 'prepared', snapshotHash: hash, snapshot: null, reason: null };
    }
    else if (action === 'unprepare') {
        if (status !== 'prepared')
            throw stateInvalid(status);
        write = { ...blank };
        event = { action: 'unprepared', snapshotHash: null, snapshot: null, reason: null };
        auditAction = AUDIT_ACTIONS.GST_RETURN_UNPREPARED;
    }
    else if (action === 'file') {
        if (status === 'filed')
            throw stateInvalid(status);
        const filedOn = assertFiledOn(body.filedOn, period, today);
        const arn = normaliseArn(body.arn);
        const body1 = await snap.buildSnapshot(ctx, returnType, period);
        snap.assertSnapshotSize(body1);
        const hash = snap.snapshotHash(body1);
        write = {
            status: 'filed', snapshot: body1, snapshotHash: hash, preparedAt: row?.preparedAt ? new Date(row.preparedAt) : null, preparedBy: row?.preparedBy?.id ?? null,
            filedAt: now, filedBy: userId, filedOn, arn, note: body.note ?? row?.note ?? null,
        };
        event = { action: 'filed', snapshotHash: hash, snapshot: body1, reason: null };
        auditAction = AUDIT_ACTIONS.GST_RETURN_FILED;
        auditSummary = { returnType, period, filedOn, arn };
    }
    else {
        if (status !== 'filed' || !row)
            throw stateInvalid(status);
        const reason = (body.reason ?? '').trim();
        if (reason.length < GST_RETURN_REASON_MIN)
            throw new AppError('GST_RETURN_REASON_REQUIRED');
        const filedSnapshot = (await repo.readSnapshot(ctx.client, ctx.companyId, row.id));
        keepSnapshot = true; // the filed snapshot stays as the baseline, so drift keeps showing until it is prepared again
        write = {
            ...blank, status: 'prepared', snapshot: null, snapshotHash: null, preparedAt: now, preparedBy: userId, note: row.note,
        };
        event = {
            action: 'reopened',
            snapshotHash: null,
            snapshot: { ...(filedSnapshot ?? {}), filing: { filedOn: row.filedOn, arn: row.arn, filedAt: row.filedAt } },
            reason,
        };
        auditAction = AUDIT_ACTIONS.GST_RETURN_REOPENED;
        auditSummary = { returnType, period, reason };
    }
    let id;
    if (!row) {
        const created = await repo.insert(ctx.client, ctx.companyId, returnType, period, write);
        if (!created)
            throw new AppError('GST_RETURN_VERSION_CONFLICT');
        id = created;
    }
    else {
        id = row.id;
        if (keepSnapshot)
            await repo.updateKeepSnapshot(ctx.client, ctx.companyId, id, write);
        else
            await repo.update(ctx.client, ctx.companyId, id, write);
    }
    await repo.insertEvent(ctx.client, ctx.companyId, id, { ...event, actorId: userId });
    await audit(ctx, auditAction, id, auditSummary);
    const fresh = await repo.find(ctx.client, ctx.companyId, returnType, period);
    const days = await loadDueDays(ctx, periodRange(period).to);
    return toView(returnType, period, fresh, days, today, null);
}
//# sourceMappingURL=gst.periods.service.js.map