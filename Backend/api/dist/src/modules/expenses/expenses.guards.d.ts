import * as mastersService from '../masters/masters.service.js';
/**
 * T-1503 D11: the party-change guard (T-1301 D11, a list since T-1402). A party that appears on any
 * expense that is not discarded cannot become a customer-only party.
 */
export declare const partyChangeGuard: mastersService.PartyChangeGuard;
