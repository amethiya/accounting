import * as repo from './purchase.documents.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import { registerPostedBillsCheck } from '../tenancy/tenancy.profile.service.js';

/**
 * T-1402 D12: the party-change guard (T-1301 D11). Purchase registers it with masters (a hook,
 * because masters -> purchase -> masters would be a cycle; masters keeps a list of guards). A party
 * that has any purchase document that is not discarded cannot become a customer-only party.
 */
export const partyChangeGuard: mastersService.PartyChangeGuard = async (ctx, change) => {
  if (change.partyType !== 'customer') return;
  if (await repo.partyHasDocuments(ctx.client, ctx.companyId, change.existing.id)) throw new AppError('PURCHASE_PARTY_HAS_DOCUMENTS');
};

mastersService.registerPartyChangeGuard(partyChangeGuard);
registerPostedBillsCheck(repo.hasPostedDocuments);
