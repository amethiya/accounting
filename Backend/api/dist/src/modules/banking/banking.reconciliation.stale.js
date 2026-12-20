import { Decimal } from 'decimal.js';
import * as repo from './banking.reconciliation.repository.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as statementService from '../statement/statement.service.js';
/** `matchId -> reason` for the matches of these entries that are stale (the first reason found, book entries first). */
export async function evaluateStale(ctx, entries) {
    const stale = new Map();
    if (entries.length === 0)
        return stale;
    const accountIds = [...new Set(entries.map((e) => e.bankAccountId))];
    const targets = new Map((await mastersService.getBankAccountPostingTargets(ctx.client, ctx.companyId, accountIds)).map((t) => [t.id, t]));
    for (const accountId of accountIds) {
        const mine = entries.filter((e) => e.bankAccountId === accountId);
        const ledgerId = targets.get(accountId)?.ledgerId ?? null;
        const books = mine.filter((e) => e.kind === 'book' && e.voucherId);
        const lines = mine.filter((e) => e.kind === 'statement' && e.txnId);
        if (books.length > 0) {
            const nets = ledgerId ? new Map((await accountingService.listLedgerVoucherNets(ctx, ledgerId, { voucherIds: books.map((e) => e.voucherId) })).map((n) => [n.voucherId, n])) : new Map();
            const missing = books.filter((e) => !nets.has(e.voucherId));
            const refs = new Map((missing.length > 0 ? await accountingService.getVoucherRefs(ctx.client, ctx.companyId, missing.map((e) => e.voucherId)) : []).map((r) => [r.id, r.status]));
            for (const e of books) {
                if (stale.has(e.matchId))
                    continue;
                const net = nets.get(e.voucherId);
                if (!net)
                    stale.set(e.matchId, refs.get(e.voucherId) === 'posted' ? 'voucher_changed' : 'voucher_not_posted');
                else if (!new Decimal(net.amount).eq(e.amount))
                    stale.set(e.matchId, 'voucher_changed');
            }
        }
        if (lines.length > 0) {
            const visible = new Set((await statementService.listTxnsForReconciliation(ctx.client, ctx.companyId, accountId, { txnIds: lines.map((e) => e.txnId) })).map((l) => l.txnId));
            for (const e of lines)
                if (!stale.has(e.matchId) && !visible.has(e.txnId))
                    stale.set(e.matchId, 'line_hidden');
        }
    }
    return stale;
}
/** The stale live matches among those covering a cheque document (what the cheque register and document views exclude from "cleared"). */
export async function staleChequeMatchIds(ctx) {
    const entries = await repo.listLiveChequeMatchEntries(ctx.client, ctx.companyId);
    return [...(await evaluateStale(ctx, entries)).keys()];
}
//# sourceMappingURL=banking.reconciliation.stale.js.map