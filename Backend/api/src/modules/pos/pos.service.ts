import type {
  PosCounter,
  PosItemList,
  PosMethod,
  PosQuote,
  PosQuoteBody,
  PosReport,
  PosReportQuery,
  PosReturnBody,
  PosSaleBody,
  PosSaleDetail,
  PosSaleListQuery,
  PosSaleView,
  PosSettings,
  PosSettingsBody,
  PosShiftDetail,
  PosShiftListQuery,
  PosShiftView,
  PosUpiCode,
  ShiftCashBody,
  ShiftCloseBody,
  ShiftOpenBody,
  ShiftSettleBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './pos.repository.js';
import { belowLimit, settleTenders, type TenderInput } from './pos.rules.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertState, auditModule, fieldError, found, insertRow, isoTime, lockOn, money, nextCode, updateRow, voucherLines, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as banking from '../banking/banking.documents.service.js';
import { getSettlements } from '../banking/banking.settlement.service.js';
import * as barcodes from '../inventory/inventory.barcodes.service.js';
import * as inventory from '../inventory/inventory.service.js';
import * as masters from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
import * as creditNotes from '../sales/sales.credit-notes.service.js';
import * as salesDocuments from '../sales/sales.documents.service.js';
import * as invoices from '../sales/sales.invoices.service.js';
import { scanToPayOf } from '../sales/sales.scan-to-pay.js';
import type { SalesTypeSpec } from '../sales/sales.types.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Shop billing. A counter sale is a sales invoice made and posted by the sales service, and each way it was paid is a
 * banking receipt set against it, so tax, stock, the customer's balance and bank matching are the ones every invoice
 * has. This module adds the shift, its cash, and nothing to the books but moved drawer cash and an approved difference.
 */
const MODULE = 'pos';
accounting.registerVoucherSource('pos_cash_move', { ownerModule: MODULE });
accounting.registerVoucherSource('pos_shift', { ownerModule: MODULE });

const WALK_IN = 'Walk-in customer';
const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const madeBy = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const supervises = (ctx: ModuleCtx): boolean => ctx.permissions.has('pos.approve');
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;

// ------------------------------------------------------------------ settings

/** The saved choices; before any are saved, the company's first cash account and no bank. */
async function effectiveSettings(ctx: ModuleCtx): Promise<Omit<repo.SettingsRecord, 'id'>> {
  const saved = await repo.findSettings(ctx);
  if (saved?.cashLedgerId) return saved;
  const cash = (await masters.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.kind === 'cash');
  return { walkInPartyId: null, upiLedgerId: null, cardLedgerId: null, maxDiscountPercent: null, receiptNote: null, ...saved, cashLedgerId: cash?.id ?? null };
}
export async function getSettings(ctx: ModuleCtx): Promise<PosSettings> {
  const { cashLedgerId, upiLedgerId, cardLedgerId, maxDiscountPercent, receiptNote } = await effectiveSettings(ctx);
  return { cashLedgerId, upiLedgerId, cardLedgerId, maxDiscountPercent, receiptNote };
}
export async function saveSettings(ctx: ModuleCtx, body: PosSettingsBody): Promise<PosSettings> {
  const accounts = new Map((await masters.listCashBankLedgers(ctx.client, ctx.companyId)).map((l) => [l.id, l.kind]));
  if (accounts.get(body.cashLedgerId) !== 'cash') throw fieldError('cashLedgerId', 'NOT_ALLOWED');
  for (const key of ['upiLedgerId', 'cardLedgerId'] as const) {
    const id = body[key];
    if (id && accounts.get(id) !== 'bank') throw fieldError(key, 'NOT_ALLOWED');
  }
  const values = { cash_ledger_id: body.cashLedgerId, upi_ledger_id: body.upiLedgerId, card_ledger_id: body.cardLedgerId, max_discount_percent: body.maxDiscountPercent, receipt_note: body.receiptNote };
  await writeSettings(ctx, values);
  await auditModule(ctx, AUDIT_ACTIONS.POS_SETTINGS_SAVED, 'pos_settings', (await repo.findSettings(ctx))!.id, { ...body });
  return getSettings(ctx);
}
async function writeSettings(ctx: ModuleCtx, values: Record<string, unknown>): Promise<void> {
  await lockOn(ctx, 'pos-settings');
  const row = await repo.findSettings(ctx);
  if (row) await updateRow(ctx, 'pos_settings', row.id, { ...values, ...changedBy(ctx) });
  else await insertRow(ctx, 'pos_settings', { ...values, ...madeBy(ctx) });
}
/** The customer a sale without a name is billed to, made the first time a shift opens. */
async function walkInCustomer(ctx: ModuleCtx): Promise<string> {
  const saved = (await repo.findSettings(ctx))?.walkInPartyId;
  if (saved) return saved;
  const { stateCode } = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!stateCode) throw new AppError('SALES_COMPANY_STATE_REQUIRED');
  const id = (await repo.findPartyNamed(ctx, WALK_IN))?.id ?? (await masters.createParty(ctx.client, ctx.companyId, { name: WALK_IN, partyType: 'customer', stateCode }, ctx.actor)).id;
  await writeSettings(ctx, { walk_in_party_id: id });
  return id;
}

// ------------------------------------------------------------------ the counter

export async function getCounter(ctx: ModuleCtx): Promise<PosCounter> {
  const settings = await effectiveSettings(ctx);
  const shift = await repo.findOpenShift(ctx, ctx.actor.userId);
  const { gstin } = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const methods: PosMethod[] = ['cash', ...(settings.upiLedgerId ? (['upi'] as const) : []), ...(settings.cardLedgerId ? (['card'] as const) : [])];
  return {
    shift: shift ? await shiftView(ctx, shift) : null,
    methods,
    maxDiscountPercent: supervises(ctx) ? null : settings.maxDiscountPercent,
    pricesIncludeTax: (await settingsService.getDocumentDefaults(ctx.client, ctx.companyId)).taxInclusivePricing,
    ready: gstin !== null && settings.cashLedgerId !== null,
  };
}
export async function listItems(ctx: ModuleCtx, search: string | undefined): Promise<PosItemList> {
  let rows = await repo.listItems(ctx, search || undefined);
  let quantity: string | undefined;
  // Not a code: perhaps a barcode, of a piece, of a box or from the weighing scale.
  if (search && !rows.some((r) => r.exact) && (await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'barcodes'))) {
    const hit = await barcodes.scan(ctx, search).catch((error: unknown) => {
      if (error instanceof AppError) return null;
      throw error;
    });
    if (hit) {
      rows = (await repo.listItems(ctx, undefined, hit.item.id)).map((r) => ({ ...r, exact: true }));
      quantity = new Decimal(hit.quantity).times(hit.unitFactor).toString();
    }
  }
  const lots = await inventory.lotsEnabled(ctx);
  return { items: rows.map(({ exact: _exact, ...i }) => ({ ...i, tracking: lots ? i.tracking : ('none' as const) })), exact: rows.find((r) => r.exact)?.id ?? null, ...(quantity ? { quantity } : {}) };
}
/** A UPI code for the amount due, when the company has a UPI ID. It records nothing. */
export async function getUpiCode(ctx: ModuleCtx, amount: string): Promise<PosUpiCode> {
  const { upiId } = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
  const { name } = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const shift = await repo.findOpenShift(ctx, ctx.actor.userId);
  const pay = await scanToPayOf({ upiId, payeeName: name, amount, number: shift?.code ?? null });
  return { code: pay ? { qr: pay.qr, upiId: pay.upiId } : null };
}

// ------------------------------------------------------------------ shifts

/** What the drawer should hold: the opening cash, cash sales less cash refunds, and cash moved in or out. */
async function expectedCash(ctx: ModuleCtx, shift: repo.ShiftRecord): Promise<string> {
  const sold = (await repo.shiftTotals(ctx, shift.id)).find((t) => t.method === 'cash')?.amount ?? '0';
  const moved = (await repo.listCashMoves(ctx, shift.id)).reduce((s, m) => (m.direction === 'in' ? s.plus(m.amount) : s.minus(m.amount)), new Decimal(0));
  return money(new Decimal(shift.openingCash).plus(sold).plus(moved));
}
async function shiftView(ctx: ModuleCtx, s: repo.ShiftRecord): Promise<PosShiftView> {
  const closed = s.closedAt !== null;
  const expected = closed ? s.expectedCash : supervises(ctx) ? await expectedCash(ctx, s) : null;
  return {
    id: s.id,
    code: s.code,
    person: { id: s.userId, name: s.userName },
    openedAt: isoTime(s.openedAt),
    closedAt: s.closedAt ? isoTime(s.closedAt) : null,
    openingCash: s.openingCash,
    expectedCash: expected,
    countedCash: s.countedCash,
    difference: s.countedCash !== null && s.expectedCash !== null ? money(new Decimal(s.countedCash).minus(s.expectedCash)) : null,
    settled: s.settledAt !== null,
  };
}
/** A cashier sees their own shifts only. */
async function visibleShift(ctx: ModuleCtx, id: string): Promise<repo.ShiftRecord> {
  const shift = await repo.findShift(ctx, id);
  return found(shift && (shift.userId === ctx.actor.userId || ctx.permissions.has('pos.export') || supervises(ctx)) ? shift : null);
}
export async function listShifts(ctx: ModuleCtx, query: PosShiftListQuery) {
  const everyone = supervises(ctx) || ctx.permissions.has('pos.export');
  const page = await repo.listShifts(ctx, query, everyone ? null : ctx.actor.userId, (r) => r);
  const data: PosShiftView[] = [];
  for (const r of page.data) data.push(await shiftView(ctx, r));
  return { ...page, data };
}
export async function getShift(ctx: ModuleCtx, id: string): Promise<PosShiftDetail> {
  const s = await visibleShift(ctx, id);
  const view = await shiftView(ctx, s);
  const counts = await repo.shiftCounts(ctx, id);
  return {
    ...view,
    note: s.note,
    settleReason: s.settleReason,
    voucherId: s.voucherId,
    totals: view.expectedCash === null ? null : await repo.shiftTotals(ctx, id),
    ...counts!,
    accounts: (await masters.listCashBankLedgers(ctx.client, ctx.companyId)).filter((l) => l.id !== s.cashLedgerId).map((l) => ({ id: l.id, name: l.name })),
    cashMoves: (await repo.listCashMoves(ctx, id)).map((m) => ({ ...m, at: isoTime(m.at) })),
  };
}
export async function openShift(ctx: ModuleCtx, body: ShiftOpenBody): Promise<PosShiftDetail> {
  await lockOn(ctx, `pos-shift:${ctx.actor.userId}`);
  if (await repo.findOpenShift(ctx, ctx.actor.userId)) throw new AppError('POS_SHIFT_OPEN');
  // Say so before the cashier counts the drawer and rings up a sale that would then be refused.
  if (!(await reviewService.isDirectPostAllowed(ctx, 'sales_invoice'))) throw new AppError('POS_REVIEW_ON');
  const { cashLedgerId } = await effectiveSettings(ctx);
  if (!cashLedgerId) throw new AppError('POS_NOT_READY');
  await walkInCustomer(ctx);
  const code = await nextCode(ctx, 'SH');
  const id = await insertRow(ctx, 'pos_shifts', { code, user_id: ctx.actor.userId, cash_ledger_id: cashLedgerId, opening_cash: body.openingCash, ...madeBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.POS_SHIFT_OPENED, 'pos_shift', id, { code, openingCash: body.openingCash });
  return getShift(ctx, id);
}
/** The shift, held against a sale or a close running at the same time. */
async function openShiftById(ctx: ModuleCtx, id: string): Promise<repo.ShiftRecord> {
  await lockOn(ctx, `pos-drawer:${id}`);
  const shift = await visibleShift(ctx, id);
  assertState(shift.closedAt === null);
  return shift;
}
export async function moveCash(ctx: ModuleCtx, id: string, body: ShiftCashBody): Promise<PosShiftDetail> {
  await assertMayPost(ctx);
  const shift = await openShiftById(ctx, id);
  const other = (await masters.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.id === body.ledgerId);
  if (!other || other.id === shift.cashLedgerId) throw fieldError('ledgerId', 'NOT_ALLOWED');
  const moveId = await insertRow(ctx, 'pos_cash_moves', { shift_id: id, direction: body.direction, ledger_id: other.id, amount: body.amount, note: body.note, ...madeBy(ctx) });
  const into = body.direction === 'in' ? new Decimal(body.amount) : new Decimal(body.amount).negated();
  const voucher = await accounting.postVoucher(ctx, {
    type: 'contra',
    date: await today(ctx),
    narration: `${shift.code}: ${body.note ?? (body.direction === 'in' ? 'cash put in the drawer' : 'cash taken from the drawer')}`,
    lines: voucherLines([
      { ledgerId: shift.cashLedgerId, amount: into },
      { ledgerId: other.id, amount: into.negated() },
    ]),
    source: { module: MODULE, type: 'pos_cash_move', id: moveId },
  });
  await updateRow(ctx, 'pos_cash_moves', moveId, { voucher_id: voucher.id });
  await auditModule(ctx, AUDIT_ACTIONS.POS_CASH_MOVED, 'pos_shift', id, { code: shift.code, direction: body.direction, amount: body.amount });
  return getShift(ctx, id);
}
export async function closeShift(ctx: ModuleCtx, id: string, body: ShiftCloseBody): Promise<PosShiftDetail> {
  const shift = await openShiftById(ctx, id);
  if (shift.userId !== ctx.actor.userId && !supervises(ctx)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'pos.approve' });
  const expected = await expectedCash(ctx, shift);
  await updateRow(ctx, 'pos_shifts', id, { closed_at: new Date(), counted_cash: body.countedCash, expected_cash: expected, note: body.note, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.POS_SHIFT_CLOSED, 'pos_shift', id, { code: shift.code, expected, counted: money(body.countedCash) });
  return getShift(ctx, id);
}
/** Writes an accepted difference to the books, so the cash account agrees with the cash that is really there. */
export async function settleShift(ctx: ModuleCtx, id: string, body: ShiftSettleBody): Promise<PosShiftDetail> {
  await assertMayPost(ctx);
  await lockOn(ctx, `pos-drawer:${id}`);
  const shift = found(await repo.findShift(ctx, id));
  assertState(shift.closedAt !== null && shift.settledAt === null && shift.countedCash !== shift.expectedCash);
  const difference = new Decimal(shift.countedCash!).minus(shift.expectedCash!);
  const { cash_difference: ledger } = await accounting.resolveLedgerDefaults(ctx, ['cash_difference']);
  const voucher = await accounting.postVoucher(ctx, {
    type: difference.gt(0) ? 'receipt' : 'payment',
    date: await today(ctx),
    narration: `${shift.code}: ${body.reason}`,
    lines: voucherLines([
      { ledgerId: shift.cashLedgerId, amount: difference },
      { ledgerId: ledger.id, amount: difference.negated() },
    ]),
    source: { module: MODULE, type: 'pos_shift', id },
  });
  await updateRow(ctx, 'pos_shifts', id, { settled_at: new Date(), settle_reason: body.reason, voucher_id: voucher.id, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.POS_SHIFT_SETTLED, 'pos_shift', id, { code: shift.code, difference: money(difference), reason: body.reason });
  return getShift(ctx, id);
}

// ------------------------------------------------------------------ sales

/** The invoice body of a cart: prices filled in from the items, and the cashier's discount limit checked. */
async function invoiceBody(ctx: ModuleCtx, cart: PosQuoteBody, date: string): Promise<salesDocuments.SalesBody> {
  const items = new Map((await masters.getItemsByIds(ctx.client, ctx.companyId, cart.lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const max = supervises(ctx) ? null : (await effectiveSettings(ctx)).maxDiscountPercent;
  return {
    date,
    customerId: cart.customerId ?? (await walkInCustomer(ctx)),
    lines: cart.lines.map((l, i) => {
      const item = items.get(l.itemId);
      if (!item || item.status !== 'active') throw fieldError(`lines.${i}.itemId`, 'INACTIVE');
      const rate = l.rate ?? item.saleRate;
      if (l.rate === null && Number(rate) === 0) throw new AppError('POS_PRICE_MISSING', { item: item.name });
      if (belowLimit(item.saleRate, rate, l.discountPercent, max)) throw new AppError('POS_DISCOUNT_LIMIT', { item: item.name, percent: max! });
      return { itemId: item.id, quantity: l.quantity, rate, ...(l.lots?.length ? { lots: l.lots } : {}), discount: l.discountPercent && Number(l.discountPercent) > 0 ? { kind: 'percent', value: l.discountPercent } : null };
    }),
  };
}
async function currentShift(ctx: ModuleCtx): Promise<repo.ShiftRecord> {
  const shift = await repo.findOpenShift(ctx, ctx.actor.userId);
  if (!shift) throw new AppError('POS_SHIFT_REQUIRED');
  return shift;
}
/** What the cart comes to, worked out by the same code that will make the invoice. Saves nothing. */
export async function quote(ctx: ModuleCtx, cart: PosQuoteBody): Promise<PosQuote> {
  await currentShift(ctx);
  const env = await salesDocuments.loadEnvironment(ctx);
  const { header: h, lines } = await salesDocuments.prepare(ctx, invoices.INVOICE_SPEC, await invoiceBody(ctx, cart, env.today), env);
  return {
    total: money(h.grandTotal ?? 0),
    taxable: money(h.taxableTotal ?? 0),
    tax: money(new Decimal(h.cgstTotal ?? 0).plus(h.sgstTotal ?? 0).plus(h.igstTotal ?? 0).plus(h.cessTotal ?? 0)),
    discount: money(h.discountTotal ?? 0),
    roundOff: money(h.roundOff ?? 0),
    lines: lines.map((l) => ({ itemId: l.itemId, rate: new Decimal(l.rate ?? 0).toFixed(2), total: money(l.lineTotal) })),
  };
}

/** The counter posts at once, so a company whose invoices need a review or an approval cannot use it for them. */
async function assertMayIssue(ctx: ModuleCtx, type: 'sales_invoice' | 'credit_note', id: string | null): Promise<void> {
  if (id) await reviewService.assertNoApprovalRule(ctx, type, id);
  else await reviewService.assertDirectPostAllowed(ctx, type);
}
async function ledgerFor(ctx: ModuleCtx, shift: repo.ShiftRecord, method: PosMethod): Promise<string> {
  if (method === 'cash') return shift.cashLedgerId;
  const settings = await effectiveSettings(ctx);
  const id = method === 'upi' ? settings.upiLedgerId : settings.cardLedgerId;
  if (!id) throw new AppError('POS_METHOD_OFF', { method });
  return id;
}
/** One receipt (or refund) per way of paying, set against the invoice. */
async function recordTenders(ctx: ModuleCtx, shift: repo.ShiftRecord, saleId: string, kind: 'receipt' | 'payment', partyId: string, invoiceId: string, date: string, tenders: readonly TenderInput[]): Promise<void> {
  for (const t of tenders) {
    const created = await banking.createDraft(
      ctx,
      kind,
      {
        date,
        cashBankLedgerId: await ledgerFor(ctx, shift, t.method),
        counterparty: { kind: 'party', partyId },
        amount: money(t.amount),
        instrument: t.method,
        ...(t.reference ? { instrumentReference: t.reference } : {}),
        allocations: [{ targetType: 'sales_invoice', targetId: invoiceId, amount: money(t.amount) }],
      },
      { origin: kind === 'receipt' ? 'sales' : 'banking' },
    );
    await banking.post(ctx, kind, created.id, { expectedVersion: 1 });
    await insertRow(ctx, 'pos_tenders', { sale_id: saleId, method: t.method, amount: money(t.amount), reference: t.reference, banking_document_id: created.id, ...madeBy(ctx) });
  }
}

export async function makeSale(ctx: ModuleCtx, body: PosSaleBody): Promise<PosSaleDetail> {
  await lockOn(ctx, `pos-sale:${body.clientRef}`);
  const earlier = await repo.findSaleByRef(ctx, body.clientRef);
  if (earlier) return saleDetail(ctx, earlier);
  await assertMayIssue(ctx, 'sales_invoice', null);
  const shift = await openShiftById(ctx, (await currentShift(ctx)).id);
  const date = await today(ctx);
  const payLater = body.payLater && body.customerId !== null;

  const { id: invoiceId } = await salesDocuments.createDraft(ctx, invoices.INVOICE_SPEC, { ...(await invoiceBody(ctx, body, date)), ...(payLater ? {} : { dueDate: date }) });
  await assertMayIssue(ctx, 'sales_invoice', invoiceId);
  const invoice = await salesDocuments.lockDocument(ctx, invoices.INVOICE_SPEC, invoiceId);
  if (!new Decimal(invoice.grandTotal).eq(body.total)) throw new AppError('POS_TOTAL_CHANGED', { total: money(invoice.grandTotal) });
  const settled = settleTenders(invoice.grandTotal, body.tenders, payLater);
  await invoices.post(ctx, invoiceId, { expectedVersion: invoice.version });

  const saleId = await insertRow(ctx, 'pos_sales', {
    shift_id: shift.id,
    kind: 'sale',
    document_id: invoiceId,
    client_ref: body.clientRef,
    sold_on: date,
    cash_received: settled.cashReceived,
    change_given: settled.change,
    on_account: settled.onAccount,
    ...madeBy(ctx),
  });
  await recordTenders(ctx, shift, saleId, 'receipt', invoice.customerId, invoiceId, date, settled.tenders);
  const sale = await getSale(ctx, saleId);
  await auditModule(ctx, AUDIT_ACTIONS.POS_SALE_MADE, 'pos_sale', saleId, { number: sale.number, total: sale.total, methods: sale.methods, onAccount: sale.onAccount });
  return sale;
}

/** Goods brought back: a credit note for the lines, and a refund of whatever the customer has then paid too much. */
export async function returnSale(ctx: ModuleCtx, id: string, body: PosReturnBody): Promise<PosSaleDetail> {
  await lockOn(ctx, `pos-sale:${body.clientRef}`);
  const earlier = await repo.findSaleByRef(ctx, body.clientRef);
  if (earlier) return saleDetail(ctx, earlier);
  const original = found(await repo.findSale(ctx, id));
  assertState(original.kind === 'sale' && !original.undone);
  await assertMayIssue(ctx, 'credit_note', null);
  const shift = await openShiftById(ctx, (await currentShift(ctx)).id);
  const date = await today(ctx);

  const spec = creditNotes.CREDIT_NOTE_SPEC;
  const { id: noteId } = await creditNotes.createFromInvoice(ctx, original.documentId, { kind: 'return', reason: body.reason });
  const draft = await salesDocuments.lockDocument(ctx, spec, noteId);
  const sold = new Map((await salesDocuments.getDetail(ctx, invoices.INVOICE_SPEC, original.documentId)).lines.map((l) => [l.id, l.lots ?? []]));
  await creditNotes.updateDraft(ctx, noteId, { date, kind: 'return', reason: body.reason, lines: body.lines.map((l) => ({ sourceLineId: l.lineId, quantity: l.quantity, lots: l.lots ?? inventory.carryLots(sold.get(l.lineId) ?? [], l.quantity) })) }, draft.version);
  await assertMayIssue(ctx, 'credit_note', noteId);
  const note = await salesDocuments.lockDocument(ctx, spec, noteId);
  await creditNotes.post(ctx, noteId, { expectedVersion: note.version });

  const [state] = await getSettlements(ctx, 'sales_invoice', [original.documentId]);
  const refund = Decimal.max(new Decimal(state?.balance ?? '0').negated(), 0);
  const saleId = await insertRow(ctx, 'pos_sales', { shift_id: shift.id, kind: 'return', document_id: noteId, original_id: id, client_ref: body.clientRef, sold_on: date, ...madeBy(ctx) });
  if (refund.gt(0)) await recordTenders(ctx, shift, saleId, 'payment', note.customerId, original.documentId, date, [{ method: body.method, amount: money(refund), reference: body.reference }]);
  const sale = await getSale(ctx, saleId);
  await auditModule(ctx, AUDIT_ACTIONS.POS_SALE_RETURNED, 'pos_sale', saleId, { number: sale.number, original: original.number, total: sale.total, refund: money(refund), reason: body.reason });
  return sale;
}

/** Takes a mistaken sale or return back while its shift is still open. After that, a sale is returned instead. */
export async function undoSale(ctx: ModuleCtx, id: string, reason: string): Promise<PosSaleDetail> {
  const sale = found(await repo.findSale(ctx, id));
  await lockOn(ctx, `pos-drawer:${sale.shiftId}`);
  assertState(!sale.undone && (found(await repo.findShift(ctx, sale.shiftId)).closedAt === null));
  const isSale = sale.kind === 'sale';
  const [type, moneyDoc, spec]: ['sales_invoice' | 'credit_note', 'receipt' | 'payment', SalesTypeSpec] = isSale ? ['sales_invoice', 'receipt', invoices.INVOICE_SPEC] : ['credit_note', 'payment', creditNotes.CREDIT_NOTE_SPEC];
  await reviewService.assertPostedChangeAllowed(ctx, type);
  for (const t of await repo.listTenders(ctx, id)) if (t.live) await banking.voidDocument(ctx, moneyDoc, t.documentId, { expectedVersion: t.version, reason });
  const { version } = await salesDocuments.lockDocument(ctx, spec, sale.documentId);
  await (isSale ? invoices.voidInvoice : creditNotes.voidCreditNote)(ctx, sale.documentId, { expectedVersion: version, reason });
  await auditModule(ctx, AUDIT_ACTIONS.POS_SALE_UNDONE, 'pos_sale', id, { number: sale.number, total: sale.total, reason });
  return getSale(ctx, id);
}

const saleView = (s: repo.SaleRecord): PosSaleView => ({
  id: s.id,
  kind: s.kind,
  documentId: s.documentId,
  number: s.number,
  at: isoTime(s.at),
  customer: s.customer,
  person: s.person,
  total: s.total,
  methods: s.methods,
  undone: s.undone,
});
export const listSales = (ctx: ModuleCtx, query: PosSaleListQuery) => repo.listSales(ctx, query, saleView);
export const getSale = async (ctx: ModuleCtx, id: string): Promise<PosSaleDetail> => saleDetail(ctx, found(await repo.findSale(ctx, id)));
async function saleDetail(ctx: ModuleCtx, s: repo.SaleRecord): Promise<PosSaleDetail> {
  const doc = await salesDocuments.getDetail(ctx, s.kind === 'sale' ? invoices.INVOICE_SPEC : creditNotes.CREDIT_NOTE_SPEC, s.documentId);
  const { name, address } = await tenancyService.getCompanyDeductorProfile(ctx.client, ctx.companyId);
  const t = doc.totals;
  return {
    ...saleView(s),
    shop: { name, address, gstin: doc.supplier.gstin },
    customerGstin: doc.customerSnapshot.gstin,
    receiptNote: (await effectiveSettings(ctx)).receiptNote,
    original: s.originalId ? { id: s.originalId, number: s.originalNumber ?? '' } : null,
    reason: doc.voidReason ?? doc.reason,
    canUndo: s.shiftOpen && !s.undone,
    lines: doc.lines.map((l) => ({
      id: l.id,
      item: { id: l.item.id, name: l.item.name },
      hsnCode: l.hsnCode,
      unit: l.item.unit,
      quantity: l.quantity ?? '0',
      rate: l.rate ?? '0',
      discount: l.discountAmount,
      taxRate: l.taxRate.rate,
      total: l.lineTotal,
      lots: l.lots ?? [],
      returnable: s.kind === 'sale' && !s.undone ? new Decimal(l.quantity ?? 0).minus(l.creditedQuantity ?? 0).toString() : '0',
    })),
    totals: { taxable: t.taxableTotal, cgst: t.cgstTotal, sgst: t.sgstTotal, igst: t.igstTotal, cess: t.cessTotal, discount: t.discountTotal, roundOff: t.roundOff },
    tenders: (await repo.listTenders(ctx, s.id)).map(({ method, amount, reference, documentId }) => ({ method, amount, reference, documentId })),
    cashReceived: s.cashReceived,
    change: s.change,
    onAccount: s.onAccount,
  };
}

export const getReport = (ctx: ModuleCtx, query: PosReportQuery): Promise<PosReport> => repo.report(ctx, query.from, query.to);
