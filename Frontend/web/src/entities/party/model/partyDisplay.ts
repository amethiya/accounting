import type { PartyType } from '@books/shared';

import { enumLabel, stateName } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';

/** The translated name of a stored `stateCode`. A code outside the current 36-entry list (a future import, per D7's doc comment) still displays, as the raw code, rather than throwing or showing nothing. */
export function resolveStateName(t: MastersT, stateCode: string): string {
  return stateName(t, stateCode);
}

const PARTY_TYPES: readonly PartyType[] = ['customer', 'supplier', 'both'];

export function partyTypeOptions(t: MastersT): { value: PartyType; label: string }[] {
  return PARTY_TYPES.map((value) => ({ value, label: enumLabel(t, 'partyType', value) }));
}
