import type { MemoBody, MemoConvertBody, MemoDetail, MemoListQuery, MemoListResponse, MemoStatus, MemoSummary, MemoUpdateBody, VersionBody, VoucherLineView } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as reports from './accounting.reports.service.js';
import * as accounting from './accounting.service.js';
import type { VoucherInput, VoucherLineInput } from './accounting.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { assertRecordVersion, assertState, auditModule, found, insertRow, likeTerm, many, nextCode, one, pageQuery, updateRow, type ModuleCtx } from '../../common/module-kit.js';

/** T-6504: memo entries, `/api/v1/accounting/memos`. Nothing here touches the books until a memo becomes a draft voucher. */

// A memo whose draft was thrown away is open again; a posted or voided one stays with its voucher.
const STATUS = `CASE WHEN m.cancelled_at IS NOT NULL THEN 'cancelled' WHEN v.id IS NOT NULL AND v.status <> 'discarded' THEN 'in_books' ELSE 'open' END`;
const SELECT = `SELECT m.id, m.code, m.type, ${STATUS} AS status, m.date::text AS date, m.remind_on::text AS "remindOn", m.narration, m.reference,
    m.reference_date::text AS "referenceDate", m.amount::text AS amount, m.lines, m.version,
    CASE WHEN ${STATUS} = 'in_books' THEN json_build_object('id', v.id, 'number', v.number, 'status', v.status) END AS voucher, count(*) OVER () AS total_rows
   FROM memo_entries m LEFT JOIN vouchers v ON v.id = m.voucher_id AND v.company_id = m.company_id`;

type Row = MemoSummary & { referenceDate: string | null; lines: VoucherLineInput[] };

const summaryOf = ({ id, code, type, status, date, remindOn, narration, reference, amount, voucher, version }: Row): MemoSummary => ({ id, code, type, status, date, remindOn, narration, reference, amount, voucher, version });

export function list(ctx: ModuleCtx, q: MemoListQuery): Promise<MemoListResponse> {
  return pageQuery<Row, MemoSummary>(
    ctx,
    q,
    `${SELECT} WHERE m.company_id = $1 AND ($2::text IS NULL OR ${STATUS} = $2) AND ($3::text IS NULL OR m.code ILIKE $3 OR m.narration ILIKE $3 OR m.reference ILIKE $3)
     ORDER BY m.date DESC, m.created_at DESC`,
    [ctx.companyId, q.status ?? null, likeTerm(q.search)],
    summaryOf,
  );
}

const load = async (ctx: ModuleCtx, id: string): Promise<Row> => found(await one<Row>(ctx, `${SELECT} WHERE m.company_id = $1 AND m.id = $2`, [ctx.companyId, id]));

/** The memo locked for a change, still open and as the caller saw it. */
async function loadOpen(ctx: ModuleCtx, id: string, version: number): Promise<Row> {
  await one(ctx, `SELECT id FROM memo_entries WHERE company_id = $1 AND id = $2 FOR UPDATE`, [ctx.companyId, id]);
  const row = await load(ctx, id);
  assertRecordVersion(row.version, version);
  assertState(row.status === 'open');
  return row;
}

export async function get(ctx: ModuleCtx, id: string): Promise<MemoDetail> {
  const row = await load(ctx, id);
  const lines: VoucherLineView[] = await reports.lineViews(
    ctx,
    row.lines.map((l, i) => ({ lineNo: i + 1, ledgerId: l.ledgerId, debit: l.debit, credit: l.credit, narration: l.narration ?? null, projectId: l.projectId ?? null, costCentreId: l.costCentreId ?? null })),
  );
  return { ...summaryOf(row), referenceDate: row.referenceDate, lines };
}

const inputOf = (body: Pick<MemoBody, 'type' | 'date' | 'narration' | 'reference' | 'referenceDate' | 'lines'>): VoucherInput => ({
  type: body.type,
  date: body.date,
  narration: body.narration ?? null,
  reference: body.reference ?? null,
  referenceDate: body.referenceDate ?? null,
  lines: body.lines.map((l) => ({ ledgerId: l.ledgerId, debit: l.debit, credit: l.credit, narration: l.narration ?? null, projectId: l.projectId ?? null, costCentreId: l.costCentreId ?? null })),
});

/** Checked like a draft voucher, so that the memo can become one. */
async function valuesOf(ctx: ModuleCtx, body: MemoBody): Promise<Record<string, unknown>> {
  const input = inputOf(body);
  await accounting.validateMemo(ctx, input);
  return {
    type: input.type,
    date: input.date,
    remind_on: body.remindOn,
    narration: input.narration,
    reference: input.reference,
    reference_date: input.referenceDate,
    amount: input.lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0)).toFixed(2),
    lines: JSON.stringify(input.lines),
    updated_by: ctx.actor.userId,
  };
}

export async function create(ctx: ModuleCtx, body: MemoBody): Promise<MemoDetail> {
  const values = await valuesOf(ctx, body);
  const code = await nextCode(ctx, 'MEMO');
  const id = await insertRow(ctx, 'memo_entries', { ...values, code, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_MEMO_SAVED, 'memo_entry', id, { code, date: body.date, amount: values['amount'] });
  return get(ctx, id);
}

export async function update(ctx: ModuleCtx, id: string, { version, ...body }: MemoUpdateBody): Promise<MemoDetail> {
  const row = await loadOpen(ctx, id, version);
  const values = await valuesOf(ctx, body);
  await updateRow(ctx, 'memo_entries', id, values);
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_MEMO_SAVED, 'memo_entry', id, { code: row.code, date: body.date, amount: values['amount'] });
  return get(ctx, id);
}

/** Makes a draft voucher. Posting it, or sending it for review, then follows the rules of every other voucher. */
export async function convert(ctx: ModuleCtx, id: string, body: MemoConvertBody): Promise<MemoDetail> {
  const row = await loadOpen(ctx, id, body.version);
  const voucher = await accounting.createDraftVoucher(ctx, inputOf({ ...row, date: body.date }));
  await updateRow(ctx, 'memo_entries', id, { voucher_id: voucher.id, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_MEMO_CONVERTED, 'memo_entry', id, { code: row.code, voucherId: voucher.id });
  return get(ctx, id);
}

export async function cancel(ctx: ModuleCtx, id: string, body: VersionBody): Promise<MemoDetail> {
  const row = await loadOpen(ctx, id, body.version);
  await updateRow(ctx, 'memo_entries', id, { cancelled_at: new Date(), voucher_id: null, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.ACCOUNTING_MEMO_CANCELLED, 'memo_entry', id, { code: row.code });
  return get(ctx, id);
}

/** Open memos whose reminder falls in these days, for the morning check. */
export function remindersBetween(ctx: Pick<ModuleCtx, 'client' | 'companyId'>, from: string, to: string): Promise<Array<{ id: string; code: string; remindOn: string; status: MemoStatus }>> {
  return many(ctx, `SELECT * FROM (${SELECT} WHERE m.company_id = $1 AND m.remind_on BETWEEN $2 AND $3) r WHERE r.status = 'open' ORDER BY r."remindOn", r.code`, [ctx.companyId, from, to]);
}
