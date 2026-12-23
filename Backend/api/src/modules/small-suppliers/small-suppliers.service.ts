import {
  SMALL_SUPPLIER_SOON_DAYS,
  smallSupplierDays,
  type SmallBillAcceptedBody,
  type SmallBillListQuery,
  type SmallBillParams,
  type SmallBillView,
  type SmallSupplierBody,
  type SmallSupplierListQuery,
  type SmallSupplierSummary,
  type SmallSupplierView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './small-suppliers.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { assertRecordVersion, auditModule, daysBetween, fieldError, found, insertRow, lockOn, money, toPage, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { addDays, financialYearOf } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import { todayIst } from '../notifications/notifications.dates.js';
import * as outstanding from '../reports/reports.outstanding.service.js';

/**
 * Which unpaid bills of micro and small suppliers must be paid by when. The rule and its sources are in
 * `packages/shared/src/small-suppliers`. The unpaid amount is the outstanding report's own figure, so both screens agree.
 * Nothing here posts, pays or changes a bill.
 */
type ReadCtx = Pick<ModuleCtx, 'client' | 'companyId' | 'actor'>;

const toView = (s: repo.SupplierRow): SmallSupplierView => ({
  id: s.id,
  name: s.name,
  size: s.size,
  udyamNumber: s.udyamNumber,
  isTrader: s.isTrader,
  agreedDays: s.agreedDays,
  daysAllowed: s.size === null ? null : smallSupplierDays({ size: s.size, isTrader: s.isTrader, agreedDays: s.agreedDays }),
  checkedOn: s.checkedOn,
  version: s.version,
});

const unpaid = async (ctx: ReadCtx, today: string, partyIds?: string[]) =>
  (await outstanding.openItemsAsOf(ctx, { side: 'payable', asOf: today, partyIds })).filter((i) => new Decimal(i.balance).gt(0));

/** Unpaid bills of the suppliers the rule covers, the most urgent first. */
async function coveredBills(ctx: ReadCtx, today: string): Promise<SmallBillView[]> {
  const suppliers = new Map((await repo.recorded(ctx)).map(toView).filter((s) => s.daysAllowed !== null).map((s) => [s.id, s]));
  if (suppliers.size === 0) return [];
  const accepted = new Map((await repo.billDates(ctx)).map((d) => [`${d.type}:${d.targetId}`, d.acceptedOn]));
  const bills = (await unpaid(ctx, today, [...suppliers.keys()])).map((i): SmallBillView => {
    const supplier = suppliers.get(i.partyId)!;
    const type = i.targetType as SmallBillView['type'];
    const acceptedOn = accepted.get(`${type}:${i.targetId}`) ?? null;
    const countedFrom = acceptedOn ?? i.date;
    const payBy = addDays(countedFrom, supplier.daysAllowed!);
    const daysLeft = daysBetween(today, payBy);
    return {
      id: i.targetId,
      type,
      number: i.number,
      supplier: { id: supplier.id, name: supplier.name },
      size: supplier.size!,
      billDate: i.date,
      countedFrom,
      acceptedOn,
      daysAllowed: supplier.daysAllowed!,
      payBy,
      daysLeft,
      balance: i.balance,
      state: daysLeft < 0 ? 'late' : daysLeft <= SMALL_SUPPLIER_SOON_DAYS ? 'soon' : 'later',
    };
  });
  return bills.sort((a, b) => a.payBy.localeCompare(b.payBy) || (a.number ?? '').localeCompare(b.number ?? '') || a.id.localeCompare(b.id));
}

const total = (bills: SmallBillView[]) => ({ count: bills.length, amount: money(bills.reduce((s, b) => s.plus(b.balance), new Decimal(0))) });

export async function summary(ctx: ReadCtx): Promise<SmallSupplierSummary> {
  const today = todayIst();
  const bills = await coveredBills(ctx, today);
  const asked = new Set((await repo.recorded(ctx)).map((s) => s.id));
  const yearEnd = financialYearOf(today, await accounting.getFyStartMonth(ctx)).endDate;
  return {
    today,
    late: total(bills.filter((b) => b.state === 'late')),
    soon: total(bills.filter((b) => b.state === 'soon')),
    byYearEnd: total(bills.filter((b) => b.payBy <= yearEnd)),
    yearEnd,
    notAsked: new Set((await unpaid(ctx, today)).map((i) => i.partyId).filter((id) => !asked.has(id))).size,
  };
}

export async function listBills(ctx: ReadCtx, q: SmallBillListQuery) {
  const needle = q.search?.toLocaleLowerCase();
  const rows = (await coveredBills(ctx, todayIst())).filter(
    (b) => (q.show === 'all' || b.state === q.show) && (!needle || b.supplier.name.toLocaleLowerCase().includes(needle) || (b.number ?? '').toLocaleLowerCase().includes(needle)),
  );
  return toPage(q, rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), rows.length);
}

export async function listSuppliers(ctx: ReadCtx, q: SmallSupplierListQuery) {
  const page = await repo.listSuppliers(ctx, q);
  return { ...page, data: page.data.map(toView) };
}

export async function saveSupplier(ctx: ModuleCtx, id: string, body: SmallSupplierBody): Promise<SmallSupplierView> {
  if (body.checkedOn && body.checkedOn > todayIst()) throw fieldError('checkedOn', 'DATE_RANGE_INVALID');
  await lockOn(ctx, `small-supplier:${id}`);
  const before = found(await repo.findSupplier(ctx, id));
  assertRecordVersion(before.version, body.version);
  const covered = body.size === 'micro' || body.size === 'small';
  const values = {
    size: body.size,
    udyam_number: body.size === 'none' ? null : body.udyamNumber,
    is_trader: covered && body.isTrader,
    agreed_days: covered ? body.agreedDays : null,
    checked_on: body.checkedOn,
    updated_by: ctx.actor.userId,
  };
  if (before.recordId) await updateRow(ctx, 'supplier_msme', before.recordId, values);
  else await insertRow(ctx, 'supplier_msme', { party_id: id, ...values, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.SMALL_SUPPLIER_SAVED, 'party', id, { name: before.name, size: values.size, isTrader: values.is_trader, agreedDays: values.agreed_days });
  return toView(found(await repo.findSupplier(ctx, id)));
}

export async function saveAccepted(ctx: ModuleCtx, { type, id }: SmallBillParams, body: SmallBillAcceptedBody): Promise<SmallBillView> {
  const today = todayIst();
  if (body.acceptedOn && body.acceptedOn > today) throw fieldError('acceptedOn', 'DATE_RANGE_INVALID');
  const find = async () => found((await coveredBills(ctx, today)).find((b) => b.type === type && b.id === id));
  await lockOn(ctx, `small-supplier-bill:${id}`);
  const before = await find();
  const row = await repo.findBillDate(ctx, type, id);
  const values = { accepted_on: body.acceptedOn, updated_by: ctx.actor.userId };
  if (row) await updateRow(ctx, 'small_supplier_bill_dates', row.id, values);
  else await insertRow(ctx, 'small_supplier_bill_dates', { target_type: type, target_id: id, ...values, created_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.SMALL_SUPPLIER_BILL_DATE_SAVED, type, id, { number: before.number, from: before.acceptedOn, to: body.acceptedOn });
  return find();
}

/** For the daily check: how many covered bills have their last day on each date from `from` to `to`. */
export async function lastDays(ctx: ReadCtx, today: string, from: string, to: string): Promise<Array<{ payBy: string; count: number }>> {
  const counts = new Map<string, number>();
  for (const b of await coveredBills(ctx, today)) if (b.payBy >= from && b.payBy <= to) counts.set(b.payBy, (counts.get(b.payBy) ?? 0) + 1);
  return [...counts].map(([payBy, count]) => ({ payBy, count }));
}
