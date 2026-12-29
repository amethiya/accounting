import {
  FOREIGN_STATE_CODE,
  type EwayBill,
  type EwayBillBody,
  type EwayBillDetail,
  type EwayBillListQuery,
  type EwayBillListResponse,
  type EwayBillNumberBody,
  type EwayBillProblem,
  type EwayBillStatus,
  type EwayPlaceUpdateBody,
  type EwaySettingsBody,
  type EwaySetup,
  type EwayTransporterUpdateBody,
  type EwayVehicleBody,
  type GovernmentCancelBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { portalFile, toPortalBill, type PortalBill } from './eway-bills.file.js';
import * as repo from './eway-bills.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, isoTime, lockOn, toPage, uniqueName, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as einvoices from '../einvoices/einvoices.service.js';
import * as gstRules from '../gst/gst.rules.service.js';
import * as gstSettings from '../gst/gst.settings.service.js';
import * as connect from '../gst-connect/gst-connect.service.js';
import * as masters from '../masters/masters.service.js';
import { listGoodsMovements, listMovementLines, type GoodsMovement } from '../sales/sales.movements.service.js';
import * as tenancy from '../tenancy/tenancy.service.js';

/**
 * T-6706: e-way bills are prepared here and made by the user on the government portal, with the bulk-upload file and the
 * number that comes back. T-7103: or made straight through the GST company. No entry in the books either way.
 */
const MODULE = 'eway-bills';
const LIMIT_RULE = 'eway_bill_threshold';
/** The portal's own limits on a document number. */
const DOC_NUMBER = /^[A-Za-z0-9/-]{1,16}$/;

/** An invoice with a live e-way bill cannot be cancelled first: the goods would travel on papers that no longer exist. */
accounting.registerVoucherVoidGuard('sales_invoice', async (ctx, invoiceId) => {
  await refuseWhileLive(ctx, invoiceId);
});
/** The government keeps an e-invoice while an e-way bill rests on it. */
einvoices.registerEinvoiceCancelGuard(refuseWhileLive);
connect.registerPracticeCleaner((client) => repo.clearPractice(client));

async function refuseWhileLive(ctx: Pick<ModuleCtx, 'client' | 'companyId'>, documentId: string): Promise<void> {
  const [bill] = await repo.listBills(ctx, [documentId]);
  if (bill?.number && !bill.practice) throw new AppError('EWAY_BILL_LIVE', { number: bill.number });
}

const view = ({ documentId: _documentId, fileMadeAt, cancelledAt, ...b }: repo.BillRow): EwayBill => ({
  ...b,
  fileMadeAt: fileMadeAt && isoTime(fileMadeAt),
  cancelledAt: cancelledAt && isoTime(cancelledAt),
});

// ---------------------------------------------------------------- setup

export async function setup(ctx: ModuleCtx): Promise<EwaySetup> {
  const [places, transporters, ownStateLimit, limit, company] = await Promise.all([
    repo.listPlaces(ctx),
    repo.listTransporters(ctx),
    repo.getOwnStateLimit(ctx),
    gstRules.getRule(ctx.client, LIMIT_RULE, gstRules.todayIst()),
    tenancy.getCompanyAddress(ctx.client, ctx.companyId),
  ]);
  return { places, transporters, ownStateLimit, limit: limit ?? '0.00', company, connection: await connect.status(ctx) };
}

export async function savePlace(ctx: ModuleCtx, id: string | null, { version, ...body }: Omit<EwayPlaceUpdateBody, 'version'> & { version?: number }): Promise<EwaySetup> {
  await lockOn(ctx, MODULE);
  const places = await repo.listPlaces(ctx);
  if (id) assertRecordVersion(found(places.find((p) => p.id === id)).version, version ?? 0);
  // The first one is the usual one, and a place no longer used cannot be.
  const isDefault = body.status === 'active' && (body.isDefault || !places.some((p) => p.isDefault && p.id !== id));
  if (isDefault) await repo.clearDefaultPlace(ctx, id);
  const values = { name: body.name, address: body.address, place: body.place, pincode: body.pincode, state_code: body.stateCode, registered: body.registered, is_default: isDefault, status: body.status, updated_by: ctx.actor.userId };
  const saved = await uniqueName(body.name, async () => {
    if (!id) return insertRow(ctx, 'eway_places', { ...values, created_by: ctx.actor.userId });
    await updateRow(ctx, 'eway_places', id, values);
    return id;
  });
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_PLACE_SAVED, 'ewaybill_place', saved, { name: body.name, status: body.status });
  return setup(ctx);
}

export async function saveTransporter(ctx: ModuleCtx, id: string | null, { version, ...body }: Omit<EwayTransporterUpdateBody, 'version'> & { version?: number }): Promise<EwaySetup> {
  await lockOn(ctx, MODULE);
  if (id) assertRecordVersion(found((await repo.listTransporters(ctx)).find((t) => t.id === id)).version, version ?? 0);
  const values = { name: body.name, transporter_id: body.transporterId, phone: body.phone, status: body.status, updated_by: ctx.actor.userId };
  const saved = await uniqueName(body.name, async () => {
    if (!id) return insertRow(ctx, 'eway_transporters', { ...values, created_by: ctx.actor.userId });
    await updateRow(ctx, 'eway_transporters', id, values);
    return id;
  });
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_TRANSPORTER_SAVED, 'ewaybill_transporter', saved, { name: body.name, status: body.status });
  return setup(ctx);
}

export async function saveSettings(ctx: ModuleCtx, body: EwaySettingsBody): Promise<EwaySetup> {
  await repo.setOwnStateLimit(ctx, body.ownStateLimit, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_SETTINGS_SAVED, 'ewaybill', ctx.companyId, { ownStateLimit: body.ownStateLimit });
  return setup(ctx);
}

// ---------------------------------------------------------------- documents

const goesTo = (d: GoodsMovement): string => d.shipToStateCode ?? d.customerStateCode;

function problemsOf(d: GoodsMovement): EwayBillProblem[] {
  const out: EwayBillProblem[] = [];
  if (d.hsnMissing) out.push('hsn_missing');
  if (!DOC_NUMBER.test(d.number ?? '')) out.push('number_too_long');
  if (d.placeOfSupply === FOREIGN_STATE_CODE || goesTo(d) === FOREIGN_STATE_CODE) out.push('export');
  return out;
}

/** The limit for a document: the national one on its date, or the company's own for goods that stay inside its state. */
async function limitReader(ctx: ModuleCtx): Promise<(d: GoodsMovement) => Promise<Decimal>> {
  const own = await repo.getOwnStateLimit(ctx);
  const byDate = new Map<string, Decimal>();
  return async (d) => {
    if (own !== null && d.supplierStateCode === goesTo(d)) return new Decimal(own);
    if (!byDate.has(d.date)) byDate.set(d.date, new Decimal((await gstRules.getRule(ctx.client, LIMIT_RULE, d.date)) ?? '0'));
    return byDate.get(d.date)!;
  };
}

const statusOf = (d: GoodsMovement, bill: repo.BillRow | undefined, limit: Decimal): EwayBillStatus =>
  bill ? (bill.number ? 'done' : 'ready') : new Decimal(d.value).gt(limit) ? 'needed' : 'not_needed';

const rowOf = (d: GoodsMovement, status: EwayBillStatus, toStateCode: string) => ({
  documentId: d.id,
  docType: d.docType,
  number: d.number,
  date: d.date,
  customerName: d.customerName,
  customerGstin: d.customerGstin,
  toStateCode,
  value: d.value,
  status,
  problems: problemsOf(d),
});

export async function list(ctx: ModuleCtx, q: EwayBillListQuery): Promise<EwayBillListResponse> {
  const term = q.search?.toLowerCase();
  const documents = (await listGoodsMovements(ctx, { range: q, docType: q.docType })).filter((d) => !term || [d.number, d.customerName].some((v) => v?.toLowerCase().includes(term)));
  const bills = new Map((await repo.listBills(ctx, documents.map((d) => d.id))).map((b) => [b.documentId, b]));
  const limitOf = await limitReader(ctx);
  const counts = { needed: 0, ready: 0, done: 0, not_needed: 0 };
  const rows = [];
  for (const d of documents) {
    const bill = bills.get(d.id);
    const status = statusOf(d, bill, await limitOf(d));
    counts[status] += 1;
    if (q.status && q.status !== status) continue;
    rows.push({
      ...rowOf(d, status, bill?.toStateCode ?? goesTo(d)),
      ewayNumber: bill?.number ?? null,
      validUntil: bill?.validUntil ?? null,
      vehicleNumber: bill?.vehicleNumber ?? null,
      fileMadeAt: bill?.fileMadeAt ? isoTime(bill.fileMadeAt) : null,
      practice: bill?.practice ?? false,
    });
  }
  return { ...toPage(q, rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), rows.length), counts };
}

async function documentOf(ctx: ModuleCtx, id: string): Promise<GoodsMovement> {
  return found((await listGoodsMovements(ctx, { ids: [id] }))[0]);
}

export async function detail(ctx: ModuleCtx, documentId: string): Promise<EwayBillDetail> {
  const d = await documentOf(ctx, documentId);
  const all = await repo.listBills(ctx, [documentId], false);
  const live = all.find((b) => !b.cancelledAt);
  // City and PIN belong to the customer's own address, so they are only offered when the goods go there.
  const elsewhere = !!d.shipToAddress && d.shipToAddress !== d.billingAddress;
  const party = elsewhere ? null : await masters.getParty(ctx.client, ctx.companyId, d.customerId);
  return {
    ...rowOf(d, statusOf(d, live, await (await limitReader(ctx))(d)), live?.toStateCode ?? goesTo(d)),
    bill: live ? view(live) : null,
    einvoiceFirst: (await einvoices.forEwayBill(ctx, documentId)).first,
    suggested: {
      toAddress: (elsewhere ? d.shipToAddress : (d.billingAddress ?? d.shipToAddress)) ?? '',
      toPlace: party?.city ?? '',
      toPincode: party?.pincode ?? '',
      toStateCode: goesTo(d) === FOREIGN_STATE_CODE ? '' : goesTo(d),
    },
    history: all.filter((b) => b.cancelledAt).map(view),
  };
}

export async function save(ctx: ModuleCtx, documentId: string, body: EwayBillBody): Promise<EwayBillDetail> {
  await lockOn(ctx, MODULE);
  const d = await documentOf(ctx, documentId);
  const [live] = await repo.listBills(ctx, [documentId]);
  assertState(!live?.number);
  assertRecordVersion(live?.version ?? 0, body.version ?? 0);
  if (d.docType === 'delivery_challan' && !body.reason) throw fieldError('reason', 'REQUIRED');
  const place = (await repo.listPlaces(ctx)).find((p) => p.id === body.placeId);
  if (!place || (place.status !== 'active' && live?.placeId !== place.id)) throw fieldError('placeId', 'REQUIRED');
  if (body.transporterId) {
    const transporter = (await repo.listTransporters(ctx)).find((t) => t.id === body.transporterId);
    if (!transporter || (transporter.status !== 'active' && live?.transporterId !== transporter.id)) throw fieldError('transporterId', 'REQUIRED');
  }
  const challan = d.docType === 'delivery_challan';
  const byRoad = body.mode === 'road';
  const values = {
    place_id: body.placeId,
    to_address: body.toAddress,
    to_place: body.toPlace,
    to_pincode: body.toPincode,
    to_state_code: body.toStateCode,
    reason: challan ? body.reason : null,
    reason_text: challan && body.reason === 'others' ? body.reasonText : null,
    mode: body.mode,
    distance_km: body.distanceKm,
    transporter_id: body.transporterId,
    transport_doc_number: body.transportDocNumber,
    transport_doc_date: body.transportDocDate,
    vehicle_number: byRoad ? body.vehicleNumber : null,
    over_dimensional: byRoad && body.overDimensional,
    updated_by: ctx.actor.userId,
  };
  // A changed bill is not the one in the last file any more.
  if (live) await updateRow(ctx, 'eway_bills', live.id, { ...values, file_made_at: null });
  const id = live?.id ?? (await insertRow(ctx, 'eway_bills', { ...values, document_id: documentId, created_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_BILL_SAVED, 'ewaybill', id, { documentNumber: d.number, mode: body.mode });
  return detail(ctx, documentId);
}

async function liveBill(ctx: ModuleCtx, documentId: string, version: number): Promise<repo.BillRow> {
  await lockOn(ctx, MODULE);
  const [live] = await repo.listBills(ctx, [documentId]);
  assertRecordVersion(found(live).version, version);
  return live!;
}

export async function saveNumber(ctx: ModuleCtx, documentId: string, body: EwayBillNumberBody): Promise<EwayBillDetail> {
  const live = await liveBill(ctx, documentId, body.version);
  // One that came straight from the government is not retyped; a practice one gives way to the real one.
  assertState(!live.number || live.source === 'typed' || live.practice);
  const d = await documentOf(ctx, documentId);
  if (body.date < d.date) throw fieldError('date', 'DATE_INVALID');
  try {
    await updateRow(ctx, 'eway_bills', live.id, { number: body.number, date: body.date, valid_until: body.validUntil, source: 'typed', is_practice: false, updated_by: ctx.actor.userId });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw new AppError('EWAY_BILL_NUMBER_USED', { number: body.number });
    throw error;
  }
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_BILL_NUMBER_SAVED, 'ewaybill', live.id, { documentNumber: d.number, number: body.number });
  return detail(ctx, documentId);
}

export async function cancel(ctx: ModuleCtx, documentId: string, body: GovernmentCancelBody): Promise<EwayBillDetail> {
  const live = await liveBill(ctx, documentId, body.version);
  if (live.practice) {
    await repo.clearPractice(ctx.client, { companyId: ctx.companyId, id: live.id });
  } else {
    if (live.number && (await connect.reaches(ctx, live))) {
      const { gstin } = await gstSettings.assertGstRegistered(ctx);
      const connection = await connect.openConnection(ctx);
      await connection.ask((p) => p.cancelEwayBill(gstin, { number: live.number!, reasonCode: body.reasonCode, reason: body.reason }));
    }
    await updateRow(ctx, 'eway_bills', live.id, { cancelled_at: new Date(), cancel_reason: body.reason, updated_by: ctx.actor.userId });
  }
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_BILL_CANCELLED, 'ewaybill', live.id, { number: live.number, reason: body.reason, practice: live.practice });
  return detail(ctx, documentId);
}

/** T-7103: gets the number straight from the government, on the e-invoice when the document has one. */
export async function generate(ctx: ModuleCtx, documentId: string): Promise<EwayBillDetail> {
  const connection = await connect.openConnection(ctx);
  await lockOn(ctx, MODULE);
  const einvoice = await einvoices.forEwayBill(ctx, documentId);
  if (einvoice.first) throw new AppError('EWAY_BILL_NEEDS_EINVOICE');
  const [{ document: d, bill, portal }] = (await portalBills(ctx, [documentId])) as [ReadyBill];
  const made = await connection.ask((p) => p.makeEwayBill(portal.fromGstin, portal, einvoice.irn));
  await updateRow(ctx, 'eway_bills', bill.id, { number: made.number, date: made.date, valid_until: made.validUntil, source: 'direct', is_practice: connection.practice, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_BILL_MADE, 'ewaybill', bill.id, { documentNumber: d.number, number: made.number, practice: connection.practice });
  return detail(ctx, documentId);
}

/** T-7103: the vehicle that carries the goods now, when the number was made without one or the goods changed trucks. */
export async function changeVehicle(ctx: ModuleCtx, documentId: string, body: EwayVehicleBody): Promise<EwayBillDetail> {
  const live = await liveBill(ctx, documentId, body.version);
  assertState(!!live.number && live.mode === 'road');
  const reason = live.vehicleNumber ? body.reason : 'first';
  if (live.vehicleNumber && reason === 'first') throw fieldError('reason', 'REQUIRED');
  const d = await documentOf(ctx, documentId);
  let validUntil = live.validUntil;
  if (await connect.reaches(ctx, live)) {
    const { gstin } = await gstSettings.assertGstRegistered(ctx);
    const connection = await connect.openConnection(ctx);
    const changed = await connection.ask((p) =>
      p.changeVehicle(gstin, {
        number: live.number!,
        mode: 1,
        vehicleNumber: body.vehicleNumber,
        overDimensional: live.overDimensional,
        fromPlace: body.fromPlace,
        fromStateCode: body.fromStateCode,
        reason,
        remark: body.remark,
        document: { number: d.number ?? '', type: d.docType === 'delivery_challan' ? 'CHL' : 'INV', date: d.date.split('-').reverse().join('/') },
      }),
    );
    validUntil = changed.validUntil ?? validUntil;
  }
  await updateRow(ctx, 'eway_bills', live.id, { vehicle_number: body.vehicleNumber, valid_until: validUntil, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_VEHICLE_CHANGED, 'ewaybill', live.id, { number: live.number, from: live.vehicleNumber, to: body.vehicleNumber, reason, practice: live.practice });
  return detail(ctx, documentId);
}

interface ReadyBill {
  document: GoodsMovement;
  bill: repo.BillRow;
  portal: PortalBill;
}
/** The portal's layout of every document asked for, or a refusal that says how many are not ready. */
async function portalBills(ctx: ModuleCtx, documentIds: string[]): Promise<ReadyBill[]> {
  const company = await gstSettings.assertGstRegistered(ctx);
  const [documents, bills, lines, places, transporters, uqcOf] = await Promise.all([
    listGoodsMovements(ctx, { ids: documentIds }),
    repo.listBills(ctx, documentIds),
    listMovementLines(ctx, documentIds),
    repo.listPlaces(ctx),
    repo.listTransporters(ctx),
    gstSettings.uqcReader(ctx),
  ]);
  const billOf = new Map(bills.map((b) => [b.documentId, b]));
  const ready = documents.filter((d) => billOf.has(d.id) && !billOf.get(d.id)!.number && problemsOf(d).length === 0);
  if (ready.length !== documentIds.length) throw new AppError('EWAY_BILL_NOT_READY', { count: documentIds.length - ready.length });
  // Oldest first, as the portal lists them.
  return ready.reverse().map((document) => {
    const bill = billOf.get(document.id)!;
    const portal = toPortalBill({
      company,
      document,
      bill,
      lines: lines.filter((l) => l.documentId === document.id),
      place: places.find((p) => p.id === bill.placeId)!,
      transporter: transporters.find((t) => t.id === bill.transporterId) ?? null,
      uqcOf,
    });
    return { document, bill, portal };
  });
}

/** The file for the portal's "Generate bulk". */
export async function makeFile(ctx: ModuleCtx, documentIds: string[]): Promise<{ body: string; filename: string }> {
  const ready = await portalBills(ctx, documentIds);
  await repo.markFileMade(ctx, ready.map((r) => r.bill.id));
  await auditModule(ctx, AUDIT_ACTIONS.EWAY_BILL_FILE_MADE, 'ewaybill', ctx.companyId, { count: ready.length });
  return { body: portalFile(ready.map((r) => r.portal)), filename: `EwayBills_${ready[0]!.portal.fromGstin}_${gstRules.todayIst()}.json` };
}
