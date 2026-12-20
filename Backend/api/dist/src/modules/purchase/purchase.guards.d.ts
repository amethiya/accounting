import * as mastersService from '../masters/masters.service.js';
/**
 * T-1402 D12: the party-change guard (T-1301 D11). Purchase registers it with masters (a hook,
 * because masters -> purchase -> masters would be a cycle; masters keeps a list of guards). A party
 * that has any purchase document that is not discarded cannot become a customer-only party.
 */
export declare const partyChangeGuard: mastersService.PartyChangeGuard;
