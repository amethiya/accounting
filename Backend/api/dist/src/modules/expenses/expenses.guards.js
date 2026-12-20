import * as repo from './expenses.documents.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
/**
 * T-1503 D11: the party-change guard (T-1301 D11, a list since T-1402). A party that appears on any
 * expense that is not discarded cannot become a customer-only party.
 */
export const partyChangeGuard = async (ctx, change) => {
    if (change.partyType !== 'customer')
        return;
    if (await repo.partyHasExpenses(ctx.client, ctx.companyId, change.existing.id))
        throw new AppError('EXPENSE_PARTY_HAS_DOCUMENTS');
};
mastersService.registerPartyChangeGuard(partyChangeGuard);
//# sourceMappingURL=expenses.guards.js.map