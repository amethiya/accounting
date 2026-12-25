import { GSTR3B_HEADS, type Gstr3bBooksCheckRow } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { Gstr3bCore, Heads } from './gst.gstr3b.compute.js';
import { listVoucherIds } from './gst.periods.repository.js';
import type { GstCtx } from './gst.types.js';
import * as accountingService from '../accounting/accounting.service.js';

/**
 * T-1907 D6 - the books check: the GSTR-3B working against the movement of the GST ledgers for the same dates.
 * Information only; it never blocks a export. Ledgers are found with the read-only `peekLedgerDefaults` (nothing is
 * provisioned by looking), and a head with no ledger yet counts as zero movement.
 *
 *   output : Output {head} ledgers, credit minus debit          vs  3.1(a) + 3.1(b) tax
 *   input  : Input {head} ledgers, debit minus credit           vs  eligible credit of the period's documents (books view,
 *                                                                   net of debit notes) plus the reverse-charge credit
 *   rcm    : RCM {head} payable ledgers, credit minus returns   vs  3.1(d) tax (payments out of the ledger are T-1909)
 *
 * The set-off and payment entries made from GSTR-3B itself (T-1909) are left out: they settle the tax, so counting them
 * would show the whole month as a difference as soon as the person has done the set-off.
 *
 * `difference` is working minus ledgers, so a journal that debits Output CGST by 100 shows 100.00.
 */

const KEYS = {
  output: { igst: 'output_igst', cgst: 'output_cgst', sgst: 'output_sgst', cess: 'output_cess' },
  input: { igst: 'input_igst', cgst: 'input_cgst', sgst: 'input_sgst', cess: 'input_cess' },
  rcm: { igst: 'rcm_igst_payable', cgst: 'rcm_cgst_payable', sgst: 'rcm_sgst_payable', cess: 'rcm_cess_payable' },
} as const;

type Line = keyof typeof KEYS;

export async function buildBooksCheck(
  ctx: Pick<GstCtx, 'client' | 'companyId'>,
  range: { from: string; to: string },
  core: Gstr3bCore,
): Promise<Gstr3bBooksCheckRow[]> {
  const allKeys = [...Object.values(KEYS.output), ...Object.values(KEYS.input), ...Object.values(KEYS.rcm)];
  const refs = await accountingService.peekLedgerDefaults(ctx, allKeys);
  const ids = Object.values(refs).flatMap((r) => (r ? [r.id] : []));
  const movements = new Map((await accountingService.getLedgerMovements(ctx, ids, range.from, range.to, await listVoucherIds(ctx.client, ctx.companyId))).map((m) => [m.ledgerId, m]));

  const ledgerAmount = (line: Line, head: (typeof GSTR3B_HEADS)[number]): Decimal => {
    const ref = refs[KEYS[line][head]];
    const m = ref ? movements.get(ref.id) : undefined;
    if (!m) return new Decimal(0);
    const debit = new Decimal(m.debit);
    const credit = new Decimal(m.credit);
    return line === 'output' ? credit.minus(debit) : line === 'input' ? debit.minus(credit) : credit.minus(m.debitNotes);
  };

  const headsOf = (h: { igst: string; cgst: string; sgst: string; cess: string }): Heads => ({
    igst: new Decimal(h.igst),
    cgst: new Decimal(h.cgst),
    sgst: new Decimal(h.sgst),
    cess: new Decimal(h.cess),
  });
  const { t31, t4 } = core;
  const working: Record<Line, Heads> = {
    output: {
      igst: new Decimal(t31.a.igst).plus(t31.b.igst),
      cgst: new Decimal(t31.a.cgst),
      sgst: new Decimal(t31.a.sgst),
      cess: new Decimal(t31.a.cess).plus(t31.b.cess),
    },
    input: (() => {
      const rcmCredit = headsOf(t4.a2);
      const other = headsOf(t4.a3);
      const f = core.booksEligibleForward;
      return {
        igst: f.igst.plus(rcmCredit.igst).plus(other.igst),
        cgst: f.cgst.plus(rcmCredit.cgst).plus(other.cgst),
        sgst: f.sgst.plus(rcmCredit.sgst).plus(other.sgst),
        cess: f.cess.plus(rcmCredit.cess).plus(other.cess),
      };
    })(),
    rcm: headsOf(t31.d),
  };

  const rows: Gstr3bBooksCheckRow[] = [];
  for (const line of ['output', 'input', 'rcm'] as const) {
    for (const head of GSTR3B_HEADS) {
      const w = working[line][head];
      const l = ledgerAmount(line, head);
      rows.push({ line, head, working: w.toFixed(2), ledgers: l.toFixed(2), difference: w.minus(l).toFixed(2) });
    }
  }
  return rows;
}
