import type { BankingCtx } from './banking.types.js';
/**
 * T-1607 D9: the post hook. A banking document created from a statement line (`statement_txn_id`) reconciles itself in
 * the transaction that posts it: one `auto` match of its voucher and that line. Called by `post` in
 * `banking.documents.service.ts` (also reached by review approval) right after the voucher is posted; any failure here
 * rolls the whole posting back.
 *
 *   - the line is locked (`FOR UPDATE`), which serialises with the statement engine's own posting;
 *   - gone, hidden or duplicate               -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'not_found' }
 *   - already posted by the statement engine  -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'statement_posted' }
 *   - on another bank account than the ledger -> 422 BANKING_RECON_ENTRY_INVALID { reason: 'other_account' }
 *   - already in a live match                 -> 409 BANKING_RECON_ALREADY_MATCHED
 *   - amount no longer equals the line        -> 422 BANKING_RECON_UNBALANCED (the draft was edited; fix the amount)
 */
export declare function matchDocumentToStatementLine(ctx: BankingCtx, doc: {
    id: string;
    docType: string;
    number: string | null;
    cashBankLedgerId: string;
    statementTxnId: string;
}, voucherId: string): Promise<void>;
