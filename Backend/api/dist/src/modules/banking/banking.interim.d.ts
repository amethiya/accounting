import type { BankingDocType } from '@books/shared';
/**
 * T-1603 interim rules for the BIG decisions still waiting on the product owner (docs/blocked.md, docs/big-decisions.md).
 * Each rule sits behind one named function so the answer is a one-place change:
 *
 *   Q-ACC-06  posting a party receipt with an unallocated amount (an advance received)
 *   Q-BNK-04  posting a party payment with an unallocated amount (an advance paid)
 *   Q-BNK-05  a cheque dated after the document date (a post-dated cheque waiting as a draft)
 *
 * The interim is the narrower behaviour: it grants nothing extra and posts nothing extra.
 */
/** Drafts may carry an on-account amount; posting (and any reallocation that leaves one on a posted document) is refused. */
export declare function assertOnAccountPostable(doc: {
    docType: BankingDocType;
    party: boolean;
    onAccountAmount: string;
}): void;
/** Save refuses a cheque dated after the document date. */
export declare function assertChequeDatingAllowed(date: string, chequeDate: string | null): void;
/**
 * T-1605: submitting is not posting. A party receipt or payment carrying an unallocated amount may be SUBMITTED (the
 * reviewer corrects the allocation, or the item waits); APPROVAL still refuses it until the PO answers Q-ACC-06 /
 * Q-BNK-04. This is the one place the submit gate forgives those two refusals.
 */
export declare function isOnAccountPending(issue: {
    code: string;
    params?: Record<string, string | number> | undefined;
}): boolean;
