import { normaliseDocNumber, type ItcBooksView } from '@books/shared';
import { Decimal } from 'decimal.js';

import { ZERO, type Amounts, type BooksDoc, type Heads } from './gst.itc-match.engine.js';
import type { GstCtx } from './gst.types.js';
import * as expensesGst from '../expenses/expenses.gst.service.js';
import * as purchaseGst from '../purchase/purchase.gst.service.js';
import type { InwardDocument } from '../purchase/purchase.gst.service.js';

/**
 * T-1906 D1/D2/D8 - the gst module's view of books inward documents. Reads purchase and expenses through their
 * SERVICES only. Reverse-charge lines are left out of every amount (RCM credit is self-assessed, D8); the eligible ITC
 * counts only `eligible` non-RCM lines (ineligible and reversal lines are reported by T-1907 from the books).
 */

export interface InwardBooks {
  doc: BooksDoc;
  /** Document facts for display. */
  info: InwardDocument;
  eligible: Heads;
  /** True when at least one line is not reverse charge. */
  hasForwardCharge: boolean;
}

function summarise(info: InwardDocument): { amounts: Amounts; eligible: Heads; hasForwardCharge: boolean } {
  const amounts: Amounts = { taxable: ZERO, igst: ZERO, cgst: ZERO, sgst: ZERO, cess: ZERO };
  const eligible: Heads = { igst: ZERO, cgst: ZERO, sgst: ZERO, cess: ZERO };
  let hasForwardCharge = false;
  let a = amounts;
  let e = eligible;
  for (const l of info.lines) {
    if (l.reverseCharge) continue;
    hasForwardCharge = true;
    a = {
      taxable: a.taxable.plus(l.taxable),
      igst: a.igst.plus(l.igst),
      cgst: a.cgst.plus(l.cgst),
      sgst: a.sgst.plus(l.sgst),
      cess: a.cess.plus(l.cess),
    };
    if (l.itcEligibility === 'eligible' && new Decimal(l.itcAmount).gt(0)) {
      e = { igst: e.igst.plus(l.igst), cgst: e.cgst.plus(l.cgst), sgst: e.sgst.plus(l.sgst), cess: e.cess.plus(l.cess) };
    }
  }
  return { amounts: a, eligible: e, hasForwardCharge };
}

/** Posted purchase bills, debit notes and expenses dated in the range that a GSTIN-registered supplier could report. */
export async function loadInwardBooks(ctx: Pick<GstCtx, 'client' | 'companyId'>, range: { from: string; to: string }): Promise<InwardBooks[]> {
  const c = { client: ctx.client, companyId: ctx.companyId };
  const [bills, expenses] = await Promise.all([purchaseGst.listUnmatchedCandidates(c, range), expensesGst.listUnmatchedCandidates(c, range)]);
  const out: InwardBooks[] = [];
  for (const info of [...bills, ...expenses]) {
    const s = summarise(info);
    if (!s.hasForwardCharge) continue; // an all-RCM document is never in the supplier's 2B
    const number = info.supplierBillNumber;
    out.push({
      info,
      eligible: s.eligible,
      hasForwardCharge: s.hasForwardCharge,
      doc: {
        documentType: info.documentType,
        id: info.id,
        supplierGstin: (info.supplierGstin ?? '').toUpperCase(),
        numberKey: number !== null && normaliseDocNumber(number) !== '' ? normaliseDocNumber(number) : null,
        date: info.date,
        billDate: info.supplierBillDate ?? info.date,
        amounts: s.amounts,
      },
    });
  }
  return out;
}

const m = (v: Decimal): string => v.toFixed(2);

export function toBooksView(b: InwardBooks): ItcBooksView {
  return {
    documentType: b.info.documentType,
    id: b.info.id,
    number: b.info.number,
    supplierBillNumber: b.info.supplierBillNumber,
    date: b.info.date,
    supplierBillDate: b.info.supplierBillDate,
    supplierName: b.info.supplierName,
    supplierGstin: b.info.supplierGstin,
    taxable: m(b.doc.amounts.taxable),
    igst: m(b.doc.amounts.igst),
    cgst: m(b.doc.amounts.cgst),
    sgst: m(b.doc.amounts.sgst),
    cess: m(b.doc.amounts.cess),
    eligibleItc: { igst: m(b.eligible.igst), cgst: m(b.eligible.cgst), sgst: m(b.eligible.sgst), cess: m(b.eligible.cess) },
  };
}
