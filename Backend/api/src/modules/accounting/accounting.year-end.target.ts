import type { AppropriationLine, CompanyEntityType, YearEndOverview, YearEndTargetMode } from '@books/shared';
import { Decimal } from 'decimal.js';

import { peekLedgerDefaults } from './accounting.ledger-defaults.js';
import type { AccountingCtx } from './accounting.types.js';
import { findLastClosing, getEntityType } from './accounting.year-end.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-2001 D2/D3: WHERE the year's profit or loss goes. This file is the one place for that rule (Q-ACC-07 A, Q-YE-01 A), so
 * another answer from the product owner changes this file and the transfer step of `accounting.year-end.close.ts` only.
 *
 *   proprietorship                         one ledger under Capital Account
 *   partnership                            one or more such ledgers, with shares that total 100.00
 *   LLP, private limited, public limited   "Surplus in Profit & Loss" under Reserves & Surplus
 *
 * Interest on capital, partner salary and commission are NOT computed: no partnership-deed rule is invented (HANDOFF §9.9).
 */
export const HUNDRED = new Decimal(100);
export const SURPLUS_LEDGER_NAME = 'Surplus in Profit & Loss';

export function transferTargetFor(entityType: CompanyEntityType | null): YearEndTargetMode | null {
  switch (entityType) {
    case null:
      return null;
    case 'proprietorship':
      return 'capital_single';
    case 'partnership':
      return 'capital_split';
    case 'llp':
    case 'private_limited':
    case 'public_limited':
      return 'reserves';
  }
}

export interface CapitalLedger {
  id: string;
  name: string;
  groupName: string;
}

/** Active ledgers in the Capital Account tree, without the Reserves & Surplus subtree (which holds the appropriation ledger). */
export async function listCapitalLedgers(ctx: AccountingCtx, opts: { includeInactive?: boolean } = {}): Promise<CapitalLedger[]> {
  const [ledgers, groups, keys] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const parentOf = new Map(groups.map((g) => [g.id, g.parentId]));
  const isCapital = (groupId: string): boolean => {
    let cursor: string | null = groupId;
    for (let hops = 0; cursor !== null && hops < 64; hops += 1) {
      if (cursor === keys.reserves_surplus) return false;
      if (cursor === keys.capital_account) return true;
      cursor = parentOf.get(cursor) ?? null;
    }
    return false;
  };
  return ledgers
    .filter((l) => (opts.includeInactive || l.status === 'active') && isCapital(l.groupId))
    .map((l) => ({ id: l.id, name: l.name, groupName: l.groupName }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

export interface ShareInput {
  ledgerId: string;
  ledgerName: string;
  sharePercent: string;
}

/** Equal shares to two decimals; the remainder of 100.00 goes to the first ledger. */
export function equalShares(ledgers: { id: string; name: string }[]): ShareInput[] {
  if (ledgers.length === 0) return [];
  const each = HUNDRED.div(ledgers.length).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const first = HUNDRED.minus(each.times(ledgers.length - 1));
  return ledgers.map((l, i) => ({ ledgerId: l.id, ledgerName: l.name, sharePercent: (i === 0 ? first : each).toFixed(2) }));
}

/**
 * T-2002 D3: the amount of each share. Half-up to the paisa, with the rounding difference on the largest share (first by
 * name on a tie), so the lines always add up to `total` exactly.
 */
export function splitAmount(total: Decimal, shares: ShareInput[]): (ShareInput & { amount: Decimal })[] {
  if (shares.length === 0) return [];
  let largest = 0;
  shares.forEach((s, i) => {
    const best = shares[largest]!;
    const cmp = new Decimal(s.sharePercent).comparedTo(best.sharePercent);
    if (cmp > 0 || (cmp === 0 && s.ledgerName.localeCompare(best.ledgerName, 'en', { sensitivity: 'base' }) < 0)) largest = i;
  });
  const allocate = (mode: Decimal.Rounding): Decimal[] => {
    const amounts = shares.map((s) => total.times(s.sharePercent).div(HUNDRED).toDecimalPlaces(2, mode));
    const rest = total.minus(amounts.reduce((a, b) => a.plus(b), new Decimal(0)));
    amounts[largest] = amounts[largest]!.plus(rest);
    return amounts;
  };
  let amounts = allocate(Decimal.ROUND_HALF_UP);
  // A few paise over many partners could push the largest share below zero; rounding down cannot.
  if (amounts.some((a) => a.isNegative())) amounts = allocate(Decimal.ROUND_DOWN);
  return shares.map((s, i) => ({ ...s, amount: amounts[i]! }));
}

/** D3: what the wizard starts from. `netProfit` is signed; the suggested amounts are unsigned. */
export async function suggestAppropriation(ctx: AccountingCtx, netProfit: Decimal): Promise<YearEndOverview['target'] & { entityType: CompanyEntityType | null }> {
  const entityType = await getEntityType(ctx.client, ctx.companyId);
  const mode = transferTargetFor(entityType);
  const total = netProfit.abs();
  if (mode === null) return { entityType, mode, eligibleLedgers: [], suggestion: [] };
  if (mode === 'reserves') {
    const { pnl_surplus: surplus } = await peekLedgerDefaults(ctx, ['pnl_surplus']);
    const line: AppropriationLine = { ledgerId: surplus?.id ?? null, ledgerName: surplus?.name ?? SURPLUS_LEDGER_NAME, sharePercent: '100.00', amount: total.toFixed(2) };
    return { entityType, mode, eligibleLedgers: [], suggestion: [line] };
  }

  const eligible = await listCapitalLedgers(ctx);
  const byId = new Map(eligible.map((l) => [l.id, l]));
  const last = await findLastClosing(ctx.client, ctx.companyId);
  // Last year's choice counts only if it was made under the same rule and every ledger is still usable.
  const lastLines = last && transferTargetFor(last.entityType) === mode && last.appropriation.every((l) => byId.has(l.ledgerId)) ? last.appropriation : [];
  let shares: ShareInput[];
  if (lastLines.length > 0) {
    shares = lastLines.map((l) => ({ ledgerId: l.ledgerId, ledgerName: byId.get(l.ledgerId)!.name, sharePercent: l.sharePercent }));
  } else if (mode === 'capital_single') {
    shares = eligible.length === 1 ? equalShares(eligible) : [];
  } else {
    shares = equalShares(eligible);
  }
  return {
    entityType,
    mode,
    eligibleLedgers: eligible,
    suggestion: splitAmount(total, shares).map((s) => ({ ledgerId: s.ledgerId, ledgerName: s.ledgerName, sharePercent: s.sharePercent, amount: s.amount.toFixed(2) })),
  };
}

/** T-2002 D3: the shares the caller sent, checked against the rule for the entity type. Reserves never reach here. */
export async function validateShares(
  ctx: AccountingCtx,
  mode: 'capital_single' | 'capital_split',
  lines: { ledgerId: string; sharePercent: string }[],
): Promise<ShareInput[]> {
  const invalid = (reason: 'single_required' | 'not_capital' | 'duplicate' | 'shares_total' | 'empty'): AppError =>
    new AppError('YEAR_END_TARGET_INVALID', { reason });
  if (lines.length === 0) throw invalid('empty');
  if (mode === 'capital_single' && lines.length !== 1) throw invalid('single_required');
  if (new Set(lines.map((l) => l.ledgerId)).size !== lines.length) throw invalid('duplicate');
  const byId = new Map((await listCapitalLedgers(ctx)).map((l) => [l.id, l]));
  if (lines.some((l) => !byId.has(l.ledgerId))) throw invalid('not_capital');
  const total = lines.reduce((sum, l) => sum.plus(l.sharePercent), new Decimal(0));
  if (!total.equals(HUNDRED) || lines.some((l) => new Decimal(l.sharePercent).isZero())) throw invalid('shares_total');
  return lines.map((l) => ({ ledgerId: l.ledgerId, ledgerName: byId.get(l.ledgerId)!.name, sharePercent: new Decimal(l.sharePercent).toFixed(2) }));
}
