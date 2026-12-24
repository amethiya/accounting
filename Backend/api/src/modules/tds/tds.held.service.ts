import {
  heldBackRate,
  tdsTaxYearLabel,
  tdsYearRange,
  TDS_CERTIFICATE_FORM,
  TDS_FIRST_DATE,
  TDS_STATEMENT_FORM,
  type CancelTdsBody,
  type CreateTdsHeldBody,
  type SetTdsHeldProofBody,
  type TdsHeldEntry,
  type TdsHeldExportQuery,
  type TdsHeldInvoice,
  type TdsHeldResponse,
  type TdsHeldResult,
  type TdsHeldSuggestion,
  type TdsHeldYearQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';

import type { TdsFile } from './tds.export.js';
import * as repo from './tds.held.repository.js';
import { listSections, lockCompany } from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import { assertVoucherRights } from './tds.write.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { writeTemplateWorkbook } from '../../lib/excel.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as journal from '../banking/banking.journal.service.js';
import * as onAccount from '../banking/banking.on-account.service.js';
import * as settlements from '../banking/banking.settlement.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as masters from '../masters/masters.service.js';
import * as salesTds from '../sales/sales.tds.service.js';

/**
 * T-5502 - tax customers held back before paying us. The amount is ours, so it moves from the customer's account to
 * "TDS Receivable" and the invoice shows as paid. The company claims it in its own return; nothing is filed here.
 */

/** Below this an unpaid amount is a rounding leftover, not tax. */
const SUGGEST_FROM = new Decimal(10);

const sum = (values: readonly string[]): string => values.reduce((a, v) => a.plus(v), new Decimal(0)).toFixed(2);

const audit = (ctx: TdsCtx, action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS], id: string, summary: Record<string, unknown>): Promise<void> =>
  recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'tds_held_back', entityId: id, summary }, ctx.actor);

interface Loaded {
  entry: TdsHeldEntry;
  voucher: { id: string; status: string; version: number };
}

async function load(ctx: TdsCtx, filter: repo.HeldFilter): Promise<Loaded[]> {
  const rows = await repo.list(ctx.client, ctx.companyId, filter);
  const ids = rows.map((r) => r.voucherId);
  const refs = new Map((await accountingService.getVoucherRefs(ctx.client, ctx.companyId, ids)).map((r) => [r.id, r]));
  const matched = await onAccount.matchedByVoucher(ctx, ids);
  return rows.map((r) => {
    const v = refs.get(r.voucherId)!;
    const state = v.status === 'draft' ? 'draft' : v.status === 'posted' ? 'recorded' : 'cancelled';
    return {
      voucher: { id: v.id, status: v.status, version: v.version },
      entry: {
        ...r,
        state,
        proof: r.inTaxStatement ? 'confirmed' : r.certificateNumber !== null ? 'certificate' : 'waiting',
        voucherNumber: v.number,
        unmatched: state === 'recorded' && r.invoiceId !== null && !matched.has(r.voucherId),
      },
    };
  });
}

async function loadOne(ctx: TdsCtx, id: string): Promise<Loaded> {
  const [held] = await load(ctx, { id });
  if (!held) throw new AppError('TDS_ENTRY_NOT_FOUND');
  return held;
}

const live = (h: Loaded): boolean => h.entry.state !== 'cancelled';

/** Used by the void guard: tax is recorded on this invoice. */
export async function hasLiveHeld(ctx: TdsCtx, invoiceId: string): Promise<boolean> {
  return (await load(ctx, { invoiceIds: [invoiceId] })).some(live);
}

export async function isHeldVoucher(ctx: Pick<TdsCtx, 'client' | 'companyId'>, voucherId: string): Promise<boolean> {
  return (await repo.list(ctx.client, ctx.companyId, { voucherId })).length > 0;
}

// ---------------------------------------------------------------- reads

/** Invoices of the year paid short by about what a known rate would hold back, with nothing recorded on them yet. */
async function suggest(ctx: TdsCtx, taxYear: number): Promise<TdsHeldSuggestion[]> {
  const { from, to } = tdsYearRange(taxYear);
  // A credit note changes what the rate applies to, so those invoices are left for a person.
  const short = (await settlements.listPartlyPaid(ctx, 'sales_invoice')).filter(
    (t) => t.date >= from && t.date <= to && new Decimal(t.adjustments).isZero() && new Decimal(t.balance).gte(SUGGEST_FROM),
  );
  if (short.length === 0) return [];
  const ids = short.map((t) => t.id);
  const recorded = new Set((await load(ctx, { invoiceIds: ids })).filter(live).map((h) => h.entry.invoiceId));
  const taxable = await salesTds.getTaxableTotals(ctx.client, ctx.companyId, ids);
  const today = todayIst();
  const sections = await listSections(ctx.client, today < from ? from : today > to ? to : today);
  const rates = [...new Set(sections.filter((s) => s.kind === 'tds').map((s) => s.rate))];
  return short.flatMap((t) => {
    if (recorded.has(t.id)) return [];
    // Tax is normally held back on the value before GST; some customers take it on the full amount.
    const rate = heldBackRate(t.balance, taxable.get(t.id) ?? '0', rates) ?? heldBackRate(t.balance, t.partyAmount, rates);
    if (rate === null) return [];
    return [{ invoiceId: t.id, invoiceNumber: t.number ?? '', invoiceDate: t.date, partyId: t.partyId, partyName: t.partyName, unpaid: t.balance, rate }];
  });
}

export async function getHeld(ctx: TdsCtx, query: TdsHeldYearQuery): Promise<TdsHeldResponse> {
  const entries = (await load(ctx, { range: tdsYearRange(query.taxYear) })).map((h) => h.entry);
  const booked = entries.filter((e) => e.state === 'recorded');
  const of = (proof: TdsHeldEntry['proof']): string => sum(booked.filter((e) => e.proof === proof).map((e) => e.tax));
  return {
    taxYear: query.taxYear,
    total: sum(booked.map((e) => e.tax)),
    confirmed: of('confirmed'),
    certificate: of('certificate'),
    waiting: of('waiting'),
    draftCount: entries.filter((e) => e.state === 'draft').length,
    entries,
    suggestions: await suggest(ctx, query.taxYear),
    canPost: await journal.canPostDirect(ctx),
  };
}

export async function getInvoices(ctx: TdsCtx, partyId: string): Promise<{ items: TdsHeldInvoice[] }> {
  const open = await settlements.getOpenItems(ctx, { partyId, direction: 'receipt' });
  return {
    items: open.items.filter((i) => i.targetType === 'sales_invoice').map((i) => ({ id: i.targetId, number: i.number, date: i.date, unpaid: i.balance })),
  };
}

// ---------------------------------------------------------------- changes

async function matchToInvoice(ctx: TdsCtx, held: Loaded): Promise<void> {
  const { invoiceId, tax } = held.entry;
  if (invoiceId !== null) await journal.matchVoucher(ctx, held.voucher, 'receipt', [{ targetType: 'sales_invoice', targetId: invoiceId, amount: tax }]);
}

export async function create(ctx: TdsCtx, body: CreateTdsHeldBody): Promise<TdsHeldResult> {
  assertVoucherRights(ctx, body.post);
  await lockCompany(ctx.client, ctx.companyId);
  const [again] = await load(ctx, { clientRef: body.clientRef });
  if (again) return { entry: again.entry };

  if (body.heldOn < TDS_FIRST_DATE || body.heldOn > todayIst()) throw new AppError('TDS_DATE_INVALID', { from: TDS_FIRST_DATE });
  const [party] = await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [body.partyId]);
  if (!party?.active || !party.ledgerId) throw new AppError('TDS_PARTY_INVALID');
  const tax = new Decimal(body.tax).toFixed(2);

  let invoice: { id: string; number: string } | null = null;
  if (body.invoiceId) {
    const [doc] = await salesTds.listTdsDocuments(ctx.client, ctx.companyId, { id: body.invoiceId });
    if (!doc || doc.partyId !== party.partyId) throw new AppError('TDS_SOURCE_INVALID');
    if (body.heldOn < doc.date) throw new AppError('TDS_DATE_INVALID', { from: doc.date });
    const [state] = await settlements.getSettlements(ctx, 'sales_invoice', [doc.id]);
    // Entries that still wait for approval have not reduced the balance yet.
    const waiting = (await load(ctx, { invoiceIds: [doc.id] })).filter((h) => h.entry.state === 'draft' || h.entry.unmatched);
    const unpaid = Decimal.max(0, new Decimal(state?.balance ?? 0).minus(sum(waiting.map((h) => h.entry.tax))));
    if (unpaid.lt(tax)) throw new AppError('TDS_HELD_EXCEEDS_INVOICE', { unpaid: unpaid.toFixed(2) }, { fieldIssues: { tax: [{ code: 'TOO_LARGE' }] } });
    invoice = { id: doc.id, number: doc.number ?? '' };
  }

  const { tds_receivable: receivable } = await accountingService.resolveLedgerDefaults({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor }, ['tds_receivable']);
  const voucherId = await journal.writeVoucher(
    ctx,
    {
      type: 'journal',
      date: body.heldOn,
      narration: `TDS held back by ${party.name}${invoice ? ` on ${invoice.number}` : ''}`,
      reference: invoice?.number ?? null,
      lines: [
        { ledgerId: receivable.id, debit: tax, credit: '0.00' },
        { ledgerId: party.ledgerId, debit: '0.00', credit: tax },
      ],
    },
    body.post,
  );
  const id = randomUUID();
  await repo.insert(ctx.client, ctx.companyId, ctx.actor.userId, {
    id, partyId: party.partyId, partyName: party.name, invoiceId: invoice?.id ?? null, invoiceNumber: invoice?.number ?? null,
    heldOn: body.heldOn, tax, note: body.note || null, voucherId, clientRef: body.clientRef,
  });
  await audit(ctx, AUDIT_ACTIONS.TDS_HELD_RECORDED, id, { partyId: party.partyId, invoiceNumber: invoice?.number ?? null, tax, voucherId, posted: body.post });
  await matchToInvoice(ctx, await loadOne(ctx, id));
  return { entry: (await loadOne(ctx, id)).entry };
}

export async function match(ctx: TdsCtx, id: string): Promise<TdsHeldResult> {
  await lockCompany(ctx.client, ctx.companyId);
  await matchToInvoice(ctx, await loadOne(ctx, id));
  return { entry: (await loadOne(ctx, id)).entry };
}

export async function setProof(ctx: TdsCtx, id: string, body: SetTdsHeldProofBody): Promise<TdsHeldResult> {
  await lockCompany(ctx.client, ctx.companyId);
  const { entry } = await loadOne(ctx, id);
  if (entry.state === 'cancelled') throw new AppError('TDS_ENTRY_STATE_INVALID', { state: entry.state });
  if (body.certificateDate !== null && body.certificateNumber === null) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { certificateNumber: [{ code: 'REQUIRED' }] } });
  }
  const keys = ['customerTan', 'certificateNumber', 'certificateDate', 'inTaxStatement'] as const;
  const changed = keys.filter((k) => entry[k] !== body[k]);
  if (changed.length > 0) {
    await repo.setProof(ctx.client, ctx.companyId, ctx.actor.userId, id, body);
    await audit(ctx, AUDIT_ACTIONS.TDS_HELD_PROOF_SET, id, { fields: changed, inTaxStatement: body.inTaxStatement });
  }
  return { entry: (await loadOne(ctx, id)).entry };
}

export async function cancel(ctx: TdsCtx, id: string, body: CancelTdsBody): Promise<TdsHeldResult> {
  await lockCompany(ctx.client, ctx.companyId);
  const { entry, voucher } = await loadOne(ctx, id);
  if (entry.state === 'cancelled') throw new AppError('TDS_ENTRY_STATE_INVALID', { state: entry.state });
  await journal.cancelVoucher(ctx, voucher, body.reason);
  await audit(ctx, AUDIT_ACTIONS.TDS_HELD_CANCELLED, id, { tax: entry.tax, voucherId: voucher.id, reason: body.reason });
  return { entry: (await loadOne(ctx, id)).entry };
}

// ---------------------------------------------------------------- Excel

const PROOF_LABEL: Record<TdsHeldEntry['proof'], string> = {
  waiting: 'Waiting for certificate',
  certificate: 'Certificate received',
  confirmed: `Seen in Form ${TDS_STATEMENT_FORM}`,
};

/** The year's list for whoever prepares the income tax return. English only, like the other working papers. */
export async function exportYear(ctx: TdsCtx, query: TdsHeldExportQuery): Promise<TdsFile> {
  if (query.confirmed !== 'true') throw new AppError('TDS_EXPORT_CONFIRM_REQUIRED');
  const entries = (await load(ctx, { range: tdsYearRange(query.taxYear) })).map((h) => h.entry).filter((e) => e.state === 'recorded').reverse();
  const label = tdsTaxYearLabel(query.taxYear);
  const body = await writeTemplateWorkbook(
    [
      {
        name: 'Tax held back',
        preamble: [`Tax customers held back, tax year ${label}`, `Claim only what also shows in Form ${TDS_STATEMENT_FORM} (earlier Form 26AS).`],
        columns: [
          { header: 'Customer', kind: 'text', width: 32 },
          { header: 'Customer TAN', kind: 'text', width: 14 },
          { header: 'Invoice', kind: 'text', width: 18 },
          { header: 'Date', kind: 'date', width: 14 },
          { header: 'Tax held back', kind: 'money', width: 16 },
          { header: 'Status', kind: 'text', width: 26 },
          { header: `Form ${TDS_CERTIFICATE_FORM} no.`, kind: 'text', width: 20 },
          { header: 'Certificate date', kind: 'date', width: 14 },
          { header: 'Voucher', kind: 'text', width: 18 },
        ],
        rows: [
          ...entries.map((e) => ({ cells: [e.partyName, e.customerTan, e.invoiceNumber, e.heldOn, e.tax, PROOF_LABEL[e.proof], e.certificateNumber, e.certificateDate, e.voucherNumber] })),
          { cells: ['Total', null, null, null, sum(entries.map((e) => e.tax)), null, null, null, null], bold: true, topBorder: true },
        ],
      },
    ],
    { textAmountNote: "Some amounts exceed Excel's exact-number range and are shown as text." },
  );
  await audit(ctx, AUDIT_ACTIONS.TDS_HELD_EXPORTED, ctx.companyId, { taxYear: query.taxYear, entries: entries.length });
  return { body, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename: `tds-held-back-${label}.xlsx`.toLowerCase() };
}
