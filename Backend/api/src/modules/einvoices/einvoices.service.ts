import {
  EINVOICE_FILE_MAX_BYTES,
  type EinvoiceAnswerResult,
  type EinvoiceDetail,
  type EinvoiceDetailsBody,
  type EinvoiceListQuery,
  type EinvoiceListResponse,
  type EinvoiceNumberBody,
  type EinvoiceProblem,
  type EinvoiceSettingsBody,
  type EinvoiceSetup,
  type EinvoiceStatus,
  type GovernmentCancelBody,
} from '@books/shared';
import QRCode from 'qrcode';

import { readAnswer } from './einvoices.answer.js';
import { isExport, problemsOf, sellerComplete, shipsElsewhere, toIrpInvoice, type InvoiceDetails, type IrpInvoice } from './einvoices.payload.js';
import { qrBelongsTo, readQr } from './einvoices.qr.js';
import * as repo from './einvoices.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, daysBetween, fieldError, found, insertRow, isoTime, lockOn, toPage, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as gstRules from '../gst/gst.rules.service.js';
import * as gstSettings from '../gst/gst.settings.service.js';
import * as connect from '../gst-connect/gst-connect.service.js';
import * as masters from '../masters/masters.service.js';
import { findPostedByNumber, listReportable, listReportableLines, registerEinvoiceStamp, type ReportableDocument } from '../sales/sales.reportable.service.js';
import * as tenancy from '../tenancy/tenancy.service.js';

/**
 * T-7102: e-invoices. Which posted invoices and credit notes need one, the file for the government site and its answer,
 * or the same straight through the GST company. Nothing here changes the books or the document.
 */
const MODULE = 'einvoices';
const HOUR = 3_600_000;
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

const live = (r: repo.EinvoiceRecord | undefined): r is repo.EinvoiceRecord & { irn: string; ackNumber: string; ackAt: Date } => !!r?.irn && !r.cancelledAt;

/** The government still holds the number, so the document must stay as it is. A practice number holds nothing. */
for (const type of ['sales_invoice', 'credit_note'] as const) {
  accounting.registerVoucherVoidGuard(type, async (ctx, documentId) => {
    const [record] = await repo.listRecords(ctx, [documentId]);
    if (!live(record) || record.practice) return;
    const [d] = await listReportable(ctx, { ids: [documentId] });
    throw new AppError('EINVOICE_LIVE', { number: d?.number ?? '' });
  });
}

type CancelGuard = (ctx: ModuleCtx, documentId: string) => Promise<void>;
const cancelGuards: CancelGuard[] = [];
/** A module whose papers rest on the e-invoice says no here by throwing. */
export function registerEinvoiceCancelGuard(guard: CancelGuard): void {
  cancelGuards.push(guard);
}

registerEinvoiceStamp(async (db, documentId) => {
  const [record] = await repo.listRecords(db, [documentId]);
  if (!live(record)) return null;
  return {
    irn: record.irn,
    ackNumber: record.ackNumber,
    ackDate: gstRules.todayIst(record.ackAt.getTime()),
    // The signed text is long, so the lightest correction keeps the squares large enough to scan.
    qr: record.signedQr ? await QRCode.toDataURL(record.signedQr, { errorCorrectionLevel: 'L', margin: 2, width: 900 }) : null,
    practice: record.practice,
  };
});
connect.registerPracticeCleaner((client) => repo.clearPractice(client));

// ---------------------------------------------------------------- setup

async function rulesOn(ctx: Db, date: string) {
  const [turnoverLimit, lateDays, lateTurnover, cancelHours] = await Promise.all(
    ['einvoice_turnover_limit', 'einvoice_late_days', 'einvoice_late_turnover', 'einvoice_cancel_hours'].map((key) => gstRules.getRule(ctx.client, key, date)),
  );
  return { turnoverLimit: turnoverLimit ?? '0.00', lateDays: Number(lateDays ?? 0), lateTurnover: lateTurnover ?? '0.00', cancelHours: Number(cancelHours ?? 0) };
}

export async function setup(ctx: ModuleCtx): Promise<EinvoiceSetup> {
  const settings = await repo.getSettings(ctx);
  const seller = await tenancy.getCompanyAsSeller(ctx.client, ctx.companyId);
  return {
    ...settings,
    aboveLimit: (await gstSettings.readSettings(ctx)).aatoBand === 'above_5cr',
    registered: !!seller.gstin && !!seller.stateCode,
    addressComplete: sellerComplete(seller),
    rules: await rulesOn(ctx, gstRules.todayIst()),
    connection: await connect.status(ctx),
  };
}

export async function saveSettings(ctx: ModuleCtx, body: EinvoiceSettingsBody): Promise<EinvoiceSetup> {
  if (body.on) await gstSettings.assertGstRegistered(ctx);
  await repo.saveSettings(ctx, body, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.EINVOICE_SETTINGS_SAVED, 'einvoice', ctx.companyId, { ...body });
  return setup(ctx);
}

// ---------------------------------------------------------------- what each document needs

/** Everything that decides about a document, read once for a whole list. */
async function reader(ctx: Db, documents: ReportableDocument[]) {
  const [settings, seller, gst, records, addresses] = [
    await repo.getSettings(ctx),
    await tenancy.getCompanyAsSeller(ctx.client, ctx.companyId),
    await gstSettings.readSettings(ctx),
    new Map((await repo.listRecords(ctx, documents.map((d) => d.id))).map((r) => [r.documentId, r])),
    new Map((await masters.listPartyAddresses(ctx.client, ctx.companyId, [...new Set(documents.map((d) => d.customerId))])).map((a) => [a.id, a])),
  ];
  const today = gstRules.todayIst();
  const { lateDays, cancelHours } = await rulesOn(ctx, today);
  const hsnDigits = Number((await gstRules.getRule(ctx.client, gst.aatoBand === 'above_5cr' ? 'hsn_min_digits_above_5cr' : 'hsn_min_digits_upto_5cr', today)) ?? 4);

  const detailsOf = (d: ReportableDocument): InvoiceDetails => {
    const r = records.get(d.id);
    // The document carries one line of address; its city and PIN come from the customer's record until someone saves them.
    const party = addresses.get(d.customerId);
    return {
      supply: r?.supply ?? 'regular',
      buyerAddress: r?.buyerAddress ?? (d.billingAddress ?? '').replace(/\s+/g, ' ').trim(),
      buyerPlace: r?.buyerPlace ?? party?.city ?? '',
      buyerPincode: r?.buyerAddress ? r.buyerPincode : (party?.pincode ?? null),
      shipPlace: r?.shipPlace ?? null,
      shipPincode: r?.shipPincode ?? null,
      countryCode: r?.countryCode ?? null,
      portCode: r?.portCode ?? null,
      shippingBillNumber: r?.shippingBillNumber ?? null,
      shippingBillDate: r?.shippingBillDate ?? null,
    };
  };
  const statusOf = (d: ReportableDocument): EinvoiceStatus => {
    const r = records.get(d.id);
    if (r?.irn) return r.cancelledAt ? 'cancelled' : 'done';
    const covered = settings.on && settings.fromDate !== null && d.date >= settings.fromDate;
    // Only untaxed goods or services: a bill of supply, which is not reported. An SEZ or export sale without tax is.
    return covered && (d.taxed || isExport(d) || r?.supply === 'sez') ? 'needed' : 'not_needed';
  };
  const problems = (d: ReportableDocument): EinvoiceProblem[] =>
    statusOf(d) === 'needed'
      ? problemsOf(d, detailsOf(d), {
          sellerComplete: sellerComplete(seller),
          hsnDigits,
          tooOld: settings.timeLimit && lateDays > 0 && daysBetween(d.date, today) > lateDays,
          sameStateTax: d.taxRegime === 'intra' && d.taxed,
        })
      : [];
  const row = (d: ReportableDocument) => {
    const r = records.get(d.id);
    return {
      documentId: d.id,
      docType: d.docType,
      number: d.number,
      date: d.date,
      customerName: d.customerName,
      customerGstin: d.customerGstin,
      value: d.grandTotal,
      status: statusOf(d),
      problems: problems(d),
      irn: r?.irn ?? null,
      ackNumber: r?.ackNumber ?? null,
      ackAt: r?.ackAt ? isoTime(r.ackAt) : null,
      hasQr: !!r?.signedQr,
      practice: r?.practice ?? false,
      fileMadeAt: r?.fileMadeAt ? isoTime(r.fileMadeAt) : null,
    };
  };
  return { seller, records, detailsOf, statusOf, problems, row, cancelHours };
}

const documentOf = async (ctx: Db, id: string): Promise<ReportableDocument> => found((await listReportable(ctx, { ids: [id] }))[0]);

export async function list(ctx: ModuleCtx, q: EinvoiceListQuery): Promise<EinvoiceListResponse> {
  const term = q.search?.toLowerCase();
  const documents = (await listReportable(ctx, { range: q, docType: q.docType })).filter((d) => !term || [d.number, d.customerName, d.customerGstin].some((v) => v?.toLowerCase().includes(term)));
  const read = await reader(ctx, documents);
  const counts = { needed: 0, done: 0, cancelled: 0, not_needed: 0 };
  for (const d of documents) counts[read.statusOf(d)] += 1;
  const rows = documents.filter((d) => !q.status || read.statusOf(d) === q.status);
  return { ...toPage(q, rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map(read.row), rows.length), counts };
}

export async function detail(ctx: ModuleCtx, documentId: string): Promise<EinvoiceDetail> {
  const d = await documentOf(ctx, documentId);
  const read = await reader(ctx, [d]);
  const r = read.records.get(documentId);
  return {
    ...read.row(d),
    isExport: isExport(d),
    shipsElsewhere: shipsElsewhere(d),
    details: read.detailsOf(d),
    source: r?.source ?? null,
    cancelBefore: live(r) ? isoTime(new Date(r.ackAt.getTime() + read.cancelHours * HOUR)) : null,
    cancelledAt: r?.cancelledAt ? isoTime(r.cancelledAt) : null,
    cancelReason: r?.cancelReason ?? null,
    version: r?.version ?? null,
  };
}

/** T-7103: what an e-way bill of the same invoice has to know. */
export async function forEwayBill(ctx: Db, documentId: string): Promise<{ irn: string | null; practice: boolean; first: boolean }> {
  const [d] = await listReportable(ctx, { ids: [documentId] });
  if (!d) return { irn: null, practice: false, first: false };
  const read = await reader(ctx, [d]);
  const r = read.records.get(documentId);
  return { irn: live(r) ? r.irn : null, practice: r?.practice ?? false, first: read.statusOf(d) === 'needed' };
}

// ---------------------------------------------------------------- details and number of one document

async function openRecord(ctx: ModuleCtx, documentId: string, version: number | null): Promise<{ document: ReportableDocument; record: repo.EinvoiceRecord | undefined }> {
  await lockOn(ctx, MODULE);
  const document = await documentOf(ctx, documentId);
  const [record] = await repo.listRecords(ctx, [documentId]);
  assertRecordVersion(record?.version ?? 0, version ?? 0);
  return { document, record };
}

/** Changes the row of a document, or makes its first one. */
async function write(ctx: ModuleCtx, documentId: string, record: repo.EinvoiceRecord | undefined, values: Record<string, unknown>): Promise<string> {
  const all = { ...values, updated_by: ctx.actor.userId };
  if (!record) return insertRow(ctx, 'einvoices', { ...all, document_id: documentId, created_by: ctx.actor.userId });
  await updateRow(ctx, 'einvoices', record.id, all);
  return record.id;
}

export async function saveDetails(ctx: ModuleCtx, documentId: string, { version, ...x }: EinvoiceDetailsBody): Promise<EinvoiceDetail> {
  const { document: d, record } = await openRecord(ctx, documentId, version);
  assertState(!record?.irn);
  if (!isExport(d) && !x.buyerPincode) throw fieldError('buyerPincode', 'REQUIRED');
  if (isExport(d) && !x.countryCode) throw fieldError('countryCode', 'REQUIRED');
  const id = await write(ctx, documentId, record, {
    supply: isExport(d) ? 'regular' : x.supply,
    buyer_address: x.buyerAddress,
    buyer_place: x.buyerPlace,
    buyer_pincode: isExport(d) ? null : x.buyerPincode,
    ship_place: x.shipPlace,
    ship_pincode: x.shipPincode,
    country_code: x.countryCode,
    port_code: x.portCode,
    shipping_bill_number: x.shippingBillNumber,
    shipping_bill_date: x.shippingBillDate,
    // Changed details are not the ones in the last file any more.
    file_made_at: null,
  });
  await auditModule(ctx, AUDIT_ACTIONS.EINVOICE_DETAILS_SAVED, 'einvoice', id, { documentNumber: d.number });
  return detail(ctx, documentId);
}

interface NewNumber {
  irn: string;
  ackNumber: string;
  ackAt: Date;
  signedQr: string | null;
  source: 'typed' | 'direct';
  practice: boolean;
}
async function storeNumber(ctx: ModuleCtx, d: ReportableDocument, record: repo.EinvoiceRecord | undefined, n: NewNumber): Promise<void> {
  let id: string;
  try {
    id = await write(ctx, d.id, record, { irn: n.irn, ack_number: n.ackNumber, ack_at: n.ackAt, signed_qr: n.signedQr, source: n.source, is_practice: n.practice });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw new AppError('EINVOICE_NUMBER_USED');
    throw error;
  }
  await auditModule(ctx, n.source === 'direct' ? AUDIT_ACTIONS.EINVOICE_MADE : AUDIT_ACTIONS.EINVOICE_NUMBER_SAVED, 'einvoice', id, { documentNumber: d.number, irn: n.irn, practice: n.practice });
}

/** A typed date has no hour, so the number counts from the end of that day. */
const endOfDay = (date: string): Date => new Date(`${date}T23:59:59+05:30`);

export async function saveNumber(ctx: ModuleCtx, documentId: string, body: EinvoiceNumberBody): Promise<EinvoiceDetail> {
  const { document: d, record } = await openRecord(ctx, documentId, body.version);
  // A number read from a file without its QR code can be completed later; anything else about it stands.
  const completes = live(record) && !record.practice && record.irn === body.irn && !record.signedQr && !!body.signedQr;
  assertState(!record?.irn || record.practice || completes);
  if (body.ackDate < d.date || body.ackDate > gstRules.todayIst()) throw fieldError('ackDate', 'DATE_INVALID');
  const { gstin } = await gstSettings.assertGstRegistered(ctx);
  if (body.signedQr) {
    const qr = readQr(body.signedQr);
    if (!qr) throw new AppError('EINVOICE_QR_UNREADABLE');
    if (!qrBelongsTo(qr, { gstin, irn: body.irn, document: d })) throw new AppError('EINVOICE_QR_DIFFERENT');
  }
  await storeNumber(ctx, d, record, { irn: body.irn, ackNumber: body.ackNumber, ackAt: endOfDay(body.ackDate), signedQr: body.signedQr, source: 'typed', practice: false });
  return detail(ctx, documentId);
}

export async function cancel(ctx: ModuleCtx, documentId: string, body: GovernmentCancelBody): Promise<EinvoiceDetail> {
  const { document: d, record } = await openRecord(ctx, documentId, body.version);
  assertState(live(record));
  const r = record as repo.EinvoiceRecord & { irn: string; ackAt: Date };
  for (const guard of cancelGuards) await guard(ctx, documentId);
  if (r.practice) {
    await repo.clearPractice(ctx.client, { companyId: ctx.companyId, id: r.id });
  } else {
    let cancelledAt = new Date();
    // One made here is cancelled here. One made on the government site, or without a connection now, was cancelled there by the user.
    if (await connect.reaches(ctx, r)) {
      const { cancelHours } = await rulesOn(ctx, gstRules.todayIst());
      if (Date.now() > r.ackAt.getTime() + cancelHours * HOUR) throw new AppError('EINVOICE_TOO_LATE', { hours: cancelHours });
      const { gstin } = await gstSettings.assertGstRegistered(ctx);
      const open = await connect.openConnection(ctx);
      ({ cancelledAt } = await open.ask((p) => p.cancelEinvoice(gstin, { irn: r.irn, reasonCode: body.reasonCode, reason: body.reason })));
    }
    await updateRow(ctx, 'einvoices', r.id, { cancelled_at: cancelledAt, cancel_reason: body.reason, updated_by: ctx.actor.userId });
  }
  await auditModule(ctx, AUDIT_ACTIONS.EINVOICE_CANCELLED, 'einvoice', r.id, { documentNumber: d.number, irn: r.irn, reason: body.reason, practice: r.practice });
  return detail(ctx, documentId);
}

// ---------------------------------------------------------------- the government's layout, by file or directly

/** Every document asked for, or a refusal that says how many are not ready. */
async function payloads(ctx: ModuleCtx, documentIds: string[]): Promise<{ document: ReportableDocument; invoice: IrpInvoice }[]> {
  await gstSettings.assertGstRegistered(ctx);
  const documents = await listReportable(ctx, { ids: documentIds });
  const read = await reader(ctx, documents);
  const ready = documents.filter((d) => read.statusOf(d) === 'needed' && read.problems(d).length === 0);
  if (ready.length !== documentIds.length) throw new AppError('EINVOICE_NOT_READY', { count: documentIds.length - ready.length });
  const lines = await listReportableLines(ctx, documentIds);
  const uqcOf = await gstSettings.uqcReader(ctx);
  const seller = { ...read.seller, gstin: read.seller.gstin!, stateCode: read.seller.stateCode! };
  // Oldest first, so the numbers follow the documents.
  return ready.reverse().map((document) => ({ document, invoice: toIrpInvoice({ seller, document, lines: lines.filter((l) => l.documentId === document.id), details: read.detailsOf(document), uqcOf }) }));
}

/** The file for the government site's "Bulk upload". */
export async function makeFile(ctx: ModuleCtx, documentIds: string[]): Promise<{ body: string; filename: string }> {
  await lockOn(ctx, MODULE);
  const made = await payloads(ctx, documentIds);
  const body = JSON.stringify(made.map((m) => m.invoice));
  if (Buffer.byteLength(body) > EINVOICE_FILE_MAX_BYTES) throw new AppError('EINVOICE_FILE_TOO_LARGE');
  await repo.markFileMade(ctx, documentIds, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.EINVOICE_FILE_MADE, 'einvoice', ctx.companyId, { count: made.length });
  return { body, filename: `EInvoices_${made[0]!.invoice.SellerDtls.Gstin}_${gstRules.todayIst()}.json` };
}

/** Sends one document through the GST company and keeps what comes back. */
export async function generate(ctx: ModuleCtx, documentId: string): Promise<EinvoiceDetail> {
  const connection = await connect.openConnection(ctx);
  await lockOn(ctx, MODULE);
  await documentOf(ctx, documentId);
  const [{ document: d, invoice }] = (await payloads(ctx, [documentId])) as [{ document: ReportableDocument; invoice: IrpInvoice }];
  const made = await connection.ask((p) => p.makeEinvoice(invoice.SellerDtls.Gstin, invoice));
  if (!connection.practice) {
    const qr = readQr(made.signedQr);
    if (!qr || !qrBelongsTo(qr, { gstin: invoice.SellerDtls.Gstin, irn: made.irn, document: d })) throw new AppError('GST_CONNECT_NO_ANSWER');
  }
  const [record] = await repo.listRecords(ctx, [documentId]);
  await storeNumber(ctx, d, record, { ...made, source: 'direct', practice: connection.practice });
  return detail(ctx, documentId);
}

/** The file that came back from the government site: every number goes to its own document. */
export async function takeAnswer(ctx: ModuleCtx, bytes: Buffer): Promise<EinvoiceAnswerResult> {
  const { gstin } = await gstSettings.assertGstRegistered(ctx);
  const answer = await readAnswer(bytes);
  if (!answer) throw new AppError('EINVOICE_ANSWER_UNREADABLE');
  await lockOn(ctx, MODULE);
  const posted = await findPostedByNumber(ctx, answer.rows.map((r) => r.number));
  const documents = new Map((await listReportable(ctx, { ids: posted.map((p) => p.id) })).map((d) => [d.id, d]));
  const records = new Map((await repo.listRecords(ctx, [...documents.keys()])).map((r) => [r.documentId, r]));
  const result: EinvoiceAnswerResult = { saved: 0, withoutQr: 0, skipped: answer.incomplete.map((number) => ({ number, why: 'incomplete' as const })) };
  const seen = new Set<string>();
  for (const row of answer.rows) {
    const skip = (why: EinvoiceAnswerResult['skipped'][number]['why']): void => void result.skipped.push({ number: row.number, why });
    const same = posted.filter((p) => p.number.toUpperCase() === row.number.toUpperCase() && (!row.docType || p.docType === row.docType) && documents.has(p.id));
    // An invoice and a credit note may share a number; without the type there is no telling which one is meant.
    const d = same.length === 1 ? documents.get(same[0]!.id)! : undefined;
    if (!d) {
      skip('unknown_document');
      continue;
    }
    const record = records.get(d.id);
    if ((record?.irn && !record.practice) || seen.has(d.id)) {
      skip('already_saved');
      continue;
    }
    const qr = row.signedQr ? readQr(row.signedQr) : null;
    if (row.ackDate < d.date || (qr && !qrBelongsTo(qr, { gstin, irn: row.irn, document: d }))) {
      skip('different');
      continue;
    }
    // A cell cut short by the spreadsheet is no code at all; the number itself is still good.
    await storeNumber(ctx, d, record, { irn: row.irn, ackNumber: row.ackNumber, ackAt: endOfDay(row.ackDate), signedQr: qr ? row.signedQr : null, source: 'typed', practice: false });
    seen.add(d.id);
    result.saved += 1;
    if (!qr) result.withoutQr += 1;
  }
  return result;
}
