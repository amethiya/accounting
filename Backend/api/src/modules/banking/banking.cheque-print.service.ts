import { DEFAULT_CHEQUE_LAYOUT, type BankingDocumentDetail, type ChequeLayout, type ChequeLayoutView, type ChequePrintBody, type ChequePrintView } from '@books/shared';

import * as documents from './banking.documents.service.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { auditModule, insertRow, many, one } from '../../common/module-kit.js';
import { amountInWords } from '../../lib/amount-in-words.js';
import { formatAmount } from '../../lib/format.js';
import { html, raw } from '../../lib/html.js';
import { renderPdf } from '../../lib/pdf.js';
import * as mastersService from '../masters/masters.service.js';
import { getCompanyNames } from '../tenancy/tenancy.service.js';

/** T-6509: writing a payment on a cheque leaf. Printing changes no entry; each print is recorded, so a second one can warn. */

const layoutRow = (ctx: BankingCtx, bankAccountId: string): Promise<{ layout: ChequeLayout } | null> =>
  one(ctx, 'SELECT layout FROM cheque_layouts WHERE company_id = $1 AND bank_account_id = $2', [ctx.companyId, bankAccountId]);

export async function getLayout(ctx: BankingCtx, bankAccountId: string): Promise<ChequeLayoutView> {
  await mastersService.getBankAccount(ctx.client, ctx.companyId, bankAccountId);
  const row = await layoutRow(ctx, bankAccountId);
  return { bankAccountId, layout: row?.layout ?? DEFAULT_CHEQUE_LAYOUT, saved: row !== null };
}

export async function putLayout(ctx: BankingCtx, bankAccountId: string, layout: ChequeLayout): Promise<ChequeLayoutView> {
  await mastersService.getBankAccount(ctx.client, ctx.companyId, bankAccountId);
  await ctx.client.query(
    `INSERT INTO cheque_layouts (bank_account_id, company_id, layout, updated_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (bank_account_id) DO UPDATE SET layout = EXCLUDED.layout, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [bankAccountId, ctx.companyId, JSON.stringify(layout), ctx.actor.userId],
  );
  await auditModule(ctx, AUDIT_ACTIONS.BANKING_CHEQUE_LAYOUT_CHANGED, 'bank_account', bankAccountId, {});
  return { bankAccountId, layout, saved: true };
}

/** A payment or a withdrawal by cheque that still stands, and is not waiting for the reviewer. */
async function printable(ctx: BankingCtx, documentId: string): Promise<BankingDocumentDetail & { cheque: NonNullable<BankingDocumentDetail['cheque']> }> {
  const doc = await documents.getDetail(ctx, documentId);
  if (!doc.cheque || doc.docType === 'receipt') throw new AppError('BANKING_CHEQUE_NOT_OURS');
  const reviewing = doc.review?.state === 'submitted' || doc.review?.state === 'returned';
  if (reviewing || (doc.status !== 'draft' && doc.status !== 'posted')) throw new AppError('BANKING_CHEQUE_STATE_INVALID', { status: reviewing ? 'under review' : doc.status, action: 'printed' });
  return { ...doc, cheque: doc.cheque };
}

async function bankAccountOf(ctx: BankingCtx, ledgerId: string): Promise<{ id: string; name: string } | null> {
  const accounts = await mastersService.listBankAccounts(ctx.client, ctx.companyId, { page: 1, pageSize: 200, status: 'all' } as never);
  const account = accounts.data.find((a) => a.ledgerId === ledgerId);
  return account ? { id: account.id, name: account.name } : null;
}

export async function getPrint(ctx: BankingCtx, documentId: string): Promise<ChequePrintView> {
  const doc = await printable(ctx, documentId);
  const bankAccount = await bankAccountOf(ctx, doc.cashBankLedger.id);
  const prints = await many<{ at: Date; by: string | null; payee: string }>(
    ctx,
    `SELECT p.printed_at AS at, u.full_name AS by, p.payee FROM cheque_prints p LEFT JOIN users u ON u.id = p.printed_by
      WHERE p.company_id = $1 AND p.document_id = $2 ORDER BY p.printed_at DESC LIMIT 20`,
    [ctx.companyId, documentId],
  );
  return {
    chequeNumber: doc.cheque.number,
    date: doc.cheque.date,
    amount: doc.amount,
    words: chequeWords(doc.amount),
    // Money moved between our own accounts is drawn in our own name.
    payee: doc.docType === 'contra' ? ((await getCompanyNames(ctx.client, [ctx.companyId])).get(ctx.companyId) ?? '') : (doc.counterparty?.name ?? ''),
    bankAccount,
    layoutSaved: bankAccount !== null && (await layoutRow(ctx, bankAccount.id)) !== null,
    prints: prints.map((p) => ({ ...p, at: p.at.toISOString() })),
  };
}

/** The leaf already says "Rupees". */
const chequeWords = (amount: string): string => amountInWords(amount).replace(/^Rupees /, '');

export async function print(ctx: BankingCtx, documentId: string, body: ChequePrintBody): Promise<Buffer> {
  const doc = await printable(ctx, documentId);
  const bankAccount = await bankAccountOf(ctx, doc.cashBankLedger.id);
  const layout = (bankAccount && (await layoutRow(ctx, bankAccount.id))?.layout) ?? DEFAULT_CHEQUE_LAYOUT;
  const pdf = await draw(layout, { ...body, date: doc.cheque.date, amount: doc.amount });
  await insertRow(ctx, 'cheque_prints', { document_id: documentId, payee: body.payee, printed_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.BANKING_CHEQUE_PRINTED, 'banking_document', documentId, { chequeNumber: doc.cheque.number });
  return pdf;
}

/** A trial page with the boxes outlined, to hold against a real leaf. */
export const sample = (layout: ChequeLayout, date: string): Promise<Buffer> =>
  draw(layout, { payee: 'Sample Payee Private Limited', accountPayee: true, date, amount: '123456.00' }, true);

interface Leaf extends ChequePrintBody {
  date: string;
  amount: string;
}

export function chequeHtml(l: ChequeLayout, leaf: Leaf, outlined = false): string {
  const at = (p: { x: number; y: number }, more = ''): string => `left:${p.x}mm;top:${p.y}mm;${more}`;
  const digits = leaf.date.split('-').reverse().join('');
  const indent = l.words.x - l.words.secondX;
  // Pure black on white is what a cheque scanner reads, whatever the company's brand colour is.
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Cheque</title><style>${raw(`
@page { size: ${l.width}mm ${l.height}mm; margin: 0; }
html, body { margin: 0; padding: 0; }
body { position: relative; width: ${l.width}mm; height: ${l.height - 0.5}mm; overflow: hidden; box-sizing: border-box; font: 600 ${l.fontSize}pt/1 Arial, "Liberation Sans", sans-serif; color: CanvasText; ${outlined ? 'border: 0.2mm dashed;' : ''} }
div { position: absolute; white-space: nowrap; }
.wrap { white-space: normal; }
.crossing { border: solid; border-width: 0.3mm 0; padding: 1mm 2mm; transform: rotate(-20deg); transform-origin: left bottom; font-size: 0.85em; }
`)}</style></head><body>
${leaf.accountPayee ? html`<div class="crossing" style="${at(l.crossing, 'margin-top:8mm;')}">A/C PAYEE ONLY</div>` : ''}
${[...digits].map((d, i) => html`<div style="${at({ x: l.date.x + i * l.date.spacing, y: l.date.y })}">${d}</div>`)}
<div style="${at(l.payee, `max-width:${l.payee.width}mm;overflow:hidden;`)}">${leaf.payee}</div>
<div class="wrap" style="${at({ x: l.words.secondX, y: l.words.y }, `width:${l.words.width + Math.max(indent, 0)}mm;text-indent:${indent}mm;line-height:${l.words.lineGap}mm;margin-top:calc(0.5em - ${l.words.lineGap / 2}mm);`)}">${chequeWords(leaf.amount)}</div>
<div style="${at(l.amount)}">**${formatAmount(leaf.amount)}**</div>
</body></html>`.value;
}

async function draw(layout: ChequeLayout, leaf: Leaf, outlined = false): Promise<Buffer> {
  const { pdf } = await renderPdf(chequeHtml(layout, leaf, outlined), {
    format: { width: layout.width, height: layout.height },
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
    unavailableReason: 'PRINTING_PDF_UNAVAILABLE',
  });
  return pdf;
}
