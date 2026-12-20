import { type AutoMatchBody, type ManualMatchBody, type BankingInstrument, type BrsStatement, type ReconAccountRow, type ReconMatch, type ReconProposalResponse, type ReconWorkspace, type StatementLineEntryBody } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
interface Account {
    id: string;
    name: string;
    bankName: string | null;
    accountNumberLast4: string;
    ledgerId: string;
    ledgerName: string;
}
/** An active bank account of THIS company that has a ledger; anything else (unknown, another company's, inactive) is `BANKING_RECON_ACCOUNT_INVALID`. */
export declare function resolveAccount(ctx: BankingCtx, bankAccountId: string): Promise<Account>;
export declare function getBrs(ctx: BankingCtx, bankAccountId: string, asOf?: string): Promise<BrsStatement>;
export declare function getWorkspace(ctx: BankingCtx, bankAccountId: string, query: {
    asOf?: string | undefined;
    from?: string | undefined;
}): Promise<ReconWorkspace>;
export declare function listAccounts(ctx: BankingCtx): Promise<{
    items: ReconAccountRow[];
}>;
/**
 * D4: the proposal (a read). Nothing is written. The `token` is what the confirmation (#4) must reproduce.
 */
export declare function previewAutoMatch(ctx: BankingCtx, bankAccountId: string, asOf: string): Promise<ReconProposalResponse>;
/**
 * D5: confirm. The proposal is recomputed after the account lock; a different token or count means the user did not see
 * what would be written, so nothing is. One `auto` match per pair, `cleared_on` = the statement line's date.
 */
export declare function confirmAutoMatch(ctx: BankingCtx, bankAccountId: string, body: AutoMatchBody): Promise<{
    created: number;
    matches: ReconMatch[];
}>;
/** D6: one match of any mix of book entries and statement lines (totals must agree), or book entries given a bank date by hand (Q-BNK-16 A). */
export declare function createManualMatch(ctx: BankingCtx, bankAccountId: string, body: ManualMatchBody): Promise<{
    match: ReconMatch;
}>;
export declare function undoMatch(ctx: BankingCtx, bankAccountId: string, matchId: string, reason?: string): Promise<{
    match: ReconMatch;
}>;
/** D9: channel to instrument. A cheque needs a 1 to 10 digit reference to carry a cheque number; otherwise it is a bank transfer. */
export declare function instrumentForLine(channel: string, reference: string | null): {
    instrument: BankingInstrument;
    chequeNumber: string | null;
};
/**
 * D9: a draft receipt (credit line) or payment (debit line) from an unreconciled, not statement-posted statement line. The
 * line is locked, so it cannot be posted by the statement engine or matched while this runs. Posting (by the caller, with
 * `banking.approve`) reconciles the entry with the line through the post hook. Returns the new draft's id and type.
 */
export declare function createEntryFromLine(ctx: BankingCtx, bankAccountId: string, txnId: string, body: Pick<StatementLineEntryBody, 'counterparty' | 'allocations' | 'narration'>): Promise<{
    id: string;
    docType: 'receipt' | 'payment';
}>;
export {};
