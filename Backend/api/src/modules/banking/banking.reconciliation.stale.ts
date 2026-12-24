import { Decimal } from 'decimal.js';

import * as repo from './banking.reconciliation.repository.js';
import type { BankingCtx } from './banking.types.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as statementService from '../statement/statement.service.js';

/**
 * T-1607 D6: stale matches. A live match is stale when its voucher is no longer posted, its current net on the bank
 * ledger differs from the snapshot taken when it was matched (a posted voucher was edited, Q-ACC-03 A), or one of its
 * statement lines is no longer visible or is now a duplicate. A stale match counts as unreconciled everywhere and is
 * listed under `needsAttention` until the user undoes it. Read-only; vouchers and lines are read through the
 * accounting and statement services. Kept apart from the reconciliation service so the document and cheque services
 * can use it without a cycle.
 */

export type StaleReason = 'voucher_not_posted' | 'voucher_changed' | 'line_hidden';

/** `matchId -> reason` for the matches of these entries that are stale (the first reason found, book entries first). */
export async function evaluateStale(ctx: Pick<BankingCtx, 'client' | 'companyId' | 'actor'>, entries: repo.LiveEntryRow[]): Promise<Map<string, StaleReason>> {
  const stale = new Map<string, StaleReason>();
  if (entries.length === 0) return stale;
  const accountIds = [...new Set(entries.map((e) => e.bankAccountId))];
  const targets = new Map((await mastersService.getBankAccountPostingTargets(ctx.client, ctx.companyId, accountIds)).map((t) => [t.id, t]));

  for (const accountId of accountIds) {
    const mine = entries.filter((e) => e.bankAccountId === accountId);
    const ledgerId = targets.get(accountId)?.ledgerId ?? null;
    const books = mine.filter((e) => e.kind === 'book' && e.voucherId);
    const lines = mine.filter((e) => e.kind === 'statement' && e.txnId);

    if (books.length > 0) {
      const nets = ledgerId ? new Map((await accountingService.listLedgerVoucherNets(ctx, ledgerId, { voucherIds: books.map((e) => e.voucherId!) })).map((n) => [n.voucherId, n])) : new Map();
      const missing = books.filter((e) => !nets.has(e.voucherId!));
      const refs = new Map((missing.length > 0 ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, missing.map((e) => e.voucherId!)) : []).map((r) => [r.id, r.status]));
      for (const e of books) {
        if (stale.has(e.matchId)) continue;
        const net = nets.get(e.voucherId!);
        if (!net) stale.set(e.matchId, refs.get(e.voucherId!) === 'posted' ? 'voucher_changed' : 'voucher_not_posted');
        else if (!new Decimal(net.amount).eq(e.amount)) stale.set(e.matchId, 'voucher_changed');
      }
    }
    if (lines.length > 0) {
      const visible = new Set((await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, accountId, { txnIds: lines.map((e) => e.txnId!) })).map((l) => l.txnId));
      for (const e of lines) if (!stale.has(e.matchId) && !visible.has(e.txnId!)) stale.set(e.matchId, 'line_hidden');
    }
  }
  return stale;
}

/** The stale live matches among those covering a cheque document (what the cheque register and document views exclude from "cleared"). */
export async function staleChequeMatchIds(ctx: BankingCtx): Promise<string[]> {
  const entries = await repo.listLiveChequeMatchEntries(ctx.client, ctx.companyId);
  return [...(await evaluateStale(ctx, entries)).keys()];
}
