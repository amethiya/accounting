import * as repo from './banking.reconciliation.repository.js';
import type { BankingCtx } from './banking.types.js';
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
export declare function evaluateStale(ctx: BankingCtx, entries: repo.LiveEntryRow[]): Promise<Map<string, StaleReason>>;
/** The stale live matches among those covering a cheque document (what the cheque register and document views exclude from "cleared"). */
export declare function staleChequeMatchIds(ctx: BankingCtx): Promise<string[]>;
