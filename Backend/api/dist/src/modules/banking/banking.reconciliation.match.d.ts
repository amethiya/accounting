/**
 * T-1607 D4: the auto-match, pure and deterministic (no I/O, no clock). Q-BNK-18 A.
 *
 * Over the unreconciled book entries and statement lines (the caller has already cut them at `asOf`):
 *   pass 1, reference:     same signed amount, a book token appears as a whole token in the line's reference or narration,
 *                          line date within [book date - 3, book date + 45] days;
 *   pass 2, amount + date: same signed amount, dates within 7 days of each other.
 * In each pass a pair is proposed only when each side has exactly one candidate among what is left; otherwise both
 * are counted as ambiguous and left for the user. Pass 1 runs before pass 2. Money is decimal.js.
 */
export interface MatchBook {
    voucherId: string;
    date: string;
    /** Signed, money in positive. */
    amount: string;
    /** Raw reference candidates: cheque number, instrument reference, voucher reference. */
    references: ReadonlyArray<string | null>;
}
export interface MatchLine {
    txnId: string;
    date: string;
    amount: string;
    reference: string | null;
    narration: string | null;
}
export type MatchRule = 'reference' | 'amount_date';
export interface MatchProposal {
    voucherId: string;
    txnId: string;
    rule: MatchRule;
    dayGap: number;
}
export interface MatchResult {
    proposals: MatchProposal[];
    ambiguousCount: number;
    token: string;
}
export declare function autoMatch(books: readonly MatchBook[], lines: readonly MatchLine[]): MatchResult;
/** SHA-256 of the sorted pairs: what the user previewed is what a confirmation must still produce. */
export declare function tokenOf(proposals: readonly Pick<MatchProposal, 'voucherId' | 'txnId'>[]): string;
