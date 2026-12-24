import * as repo from './sales.documents.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import { registerPostedBillsCheck } from '../tenancy/tenancy.profile.service.js';

/**
 * T-1302 D15: the party-change guard (T-1301 D11). Sales registers it with masters (a hook,
 * because masters -> sales -> masters would be a cycle). A party that has any sales document
 * that is not discarded cannot become a supplier-only party.
 */
export const partyChangeGuard: mastersService.PartyChangeGuard = async (ctx, change) => {
  if (change.partyType !== 'supplier') return;
  if (await repo.partyHasDocuments(ctx.client, ctx.companyId, change.existing.id)) throw new AppError('SALES_PARTY_HAS_DOCUMENTS');
};

mastersService.registerPartyChangeGuard(partyChangeGuard);
registerPostedBillsCheck(repo.hasPostedDocuments);
