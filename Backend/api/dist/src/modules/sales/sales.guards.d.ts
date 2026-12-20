import * as mastersService from '../masters/masters.service.js';
/**
 * T-1302 D15: the party-change guard (T-1301 D11). Sales registers it with masters (a hook,
 * because masters -> sales -> masters would be a cycle). A party that has any sales document
 * that is not discarded cannot become a supplier-only party.
 */
export declare const partyChangeGuard: mastersService.PartyChangeGuard;
