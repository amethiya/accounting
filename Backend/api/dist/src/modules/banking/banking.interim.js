import { Decimal } from 'decimal.js';
import { AppError } from '../../common/errors.js';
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
export function assertOnAccountPostable(doc) {
    if (!doc.party || !new Decimal(doc.onAccountAmount).gt(0))
        return;
    throw new AppError('BANKING_DECISION_PENDING', { decision: doc.docType === 'receipt' ? 'Q-ACC-06' : 'Q-BNK-04' });
}
/** Save refuses a cheque dated after the document date. */
export function assertChequeDatingAllowed(date, chequeDate) {
    if (chequeDate !== null && chequeDate > date)
        throw new AppError('BANKING_DECISION_PENDING', { decision: 'Q-BNK-05' });
}
/**
 * T-1605: submitting is not posting. A party receipt or payment carrying an unallocated amount may be SUBMITTED (the
 * reviewer corrects the allocation, or the item waits); APPROVAL still refuses it until the PO answers Q-ACC-06 /
 * Q-BNK-04. This is the one place the submit gate forgives those two refusals.
 */
export function isOnAccountPending(issue) {
    return issue.code === 'BANKING_DECISION_PENDING' && (issue.params?.decision === 'Q-ACC-06' || issue.params?.decision === 'Q-BNK-04');
}
//# sourceMappingURL=banking.interim.js.map