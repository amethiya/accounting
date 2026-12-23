import type { InterestChargesRow, InterestChargesSection, InterestChargesSummaryQuery, InterestChargesSummaryResponse } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { ReportCtx } from './reports.types.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2004 D4 (Q-ITR-04 A): which ledgers count as interest and bank or finance charges. A guess by name, so every caller
 * shows the ledgers it matched and lets the user choose others.
 */
const KEYWORDS = [
  'interest', 'bank charge', 'finance charge', 'finance cost', 'processing fee', 'loan charge', 'late fee', 'late payment',
  'penal', 'overdue charge', 'bounce', 'cheque return', 'ब्याज', 'बैंक शुल्क',
];

export function isInterestOrChargeLedger(name: string): boolean {
  const n = name.normalize('NFC').toLowerCase();
  return KEYWORDS.some((k) => n.includes(k));
}

/** Income and expense ledgers, by name. */
export async function listProfitLedgers(ctx: ReportCtx): Promise<mastersService.ReportLedger[]> {
  const ledgers = await mastersService.listReportLedgers(ctx.client, ctx.companyId);
  return ledgers
    .filter((l) => l.nature === 'income' || l.nature === 'expense')
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function interestCharges(ctx: ReportCtx, q: InterestChargesSummaryQuery): Promise<Omit<InterestChargesSummaryResponse, 'meta'>> {
  const chosen = q.ledgerIds ? new Set(q.ledgerIds) : null;
  const all = await listProfitLedgers(ctx);
  const included = (l: mastersService.ReportLedger): boolean => (chosen ? chosen.has(l.id) : isInterestOrChargeLedger(l.name));
  const ledgers = all.filter(included);
  const moves = await accountingReports.ledgerMovements({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor }, q);
  const section = (nature: 'income' | 'expense'): InterestChargesSection => {
    const rows: InterestChargesRow[] = ledgers
      .filter((l) => l.nature === nature)
      .map((l) => {
        const debit = new Decimal(moves.get(l.id)?.debit ?? '0');
        const credit = new Decimal(moves.get(l.id)?.credit ?? '0');
        const net = nature === 'expense' ? debit.minus(credit) : credit.minus(debit);
        return { ledgerId: l.id, name: l.name, groupName: l.groupName, debit: debit.toFixed(2), credit: credit.toFixed(2), net: net.toFixed(2) };
      });
    const sum = (key: 'debit' | 'credit' | 'net'): string => rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toFixed(2);
    return { rows, debit: sum('debit'), credit: sum('credit'), net: sum('net') };
  };
  return {
    paid: section('expense'),
    received: section('income'),
    selectedByName: chosen === null,
    ledgers: all.map((l) => ({ id: l.id, name: l.name, groupName: l.groupName, selected: included(l) })),
  };
}
