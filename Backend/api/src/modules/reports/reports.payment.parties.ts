import type { OutstandingSide, PaymentUserRef } from '@books/shared';
import type { PoolClient } from 'pg';

import { AppError } from '../../common/errors.js';
import { getUserBasics } from '../auth/auth.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1712: shared checks for the reminder and follow-up services. Parties are read through Masters' public
 * service; people through the auth module's public basics. No tables of other modules are touched.
 */

export interface PaymentParty {
  id: string;
  name: string;
  email: string | null;
}

/** D3/D8: the party must exist in this company, be active, and be of the side's kind (customer or both / supplier or both). */
export async function requireParty(client: PoolClient, companyId: string, partyId: string, side: OutstandingSide): Promise<PaymentParty> {
  let party: Awaited<ReturnType<typeof mastersService.getParty>>;
  try {
    party = await mastersService.getParty(client, companyId, partyId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('PAYMENT_PARTY_INVALID', { reason: 'not_found' });
    throw err;
  }
  const kindOk = side === 'receivable' ? party.partyType !== 'supplier' : party.partyType !== 'customer';
  if (!kindOk) throw new AppError('PAYMENT_PARTY_INVALID', { reason: side === 'receivable' ? 'not_customer' : 'not_supplier' });
  if (party.status !== 'active') throw new AppError('PAYMENT_PARTY_INVALID', { reason: 'inactive' });
  return { id: party.id, name: party.name, email: party.email };
}

/** Party names by id (any status: an old reminder keeps showing the name of a since-deactivated party). */
export async function partyNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const parties = await mastersService.listPartiesForReports(client, companyId, { ids: [...new Set(ids)] });
  return new Map(parties.map((p) => [p.id, p.name]));
}

/** `{ userId, fullName }` for each id; an unknown id (cannot happen: FK) falls back to an empty name. */
export async function userRefs(ids: string[]): Promise<Map<string, PaymentUserRef>> {
  const people = await getUserBasics(ids);
  return new Map(people.map((p) => [p.id, { userId: p.id, fullName: p.fullName }]));
}

export const refOf = (refs: Map<string, PaymentUserRef>, userId: string): PaymentUserRef => refs.get(userId) ?? { userId, fullName: '' };
