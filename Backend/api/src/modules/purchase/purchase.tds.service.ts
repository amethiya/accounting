import type { PoolClient } from 'pg';

import * as repo from './purchase.tds.repository.js';

/**
 * T-4901 - the tds module's read-only window onto posted purchase bills. The amount is before GST, less posted debit notes on the bill.
 * It takes no permission decisions (the tds module does).
 */
export interface TdsDocument {
  id: string;
  number: string | null;
  date: string;
  partyId: string;
  amount: string;
}

/** Posted documents dated in a range, or one posted document by id. */
export async function listTdsDocuments(client: PoolClient, companyId: string, filter: { from: string; to: string } | { id: string }): Promise<TdsDocument[]> {
  return (await repo.listTdsDocuments(client, companyId, filter)).map((r) => ({ id: r.id, number: r.number, date: r.date, partyId: r.party_id, amount: r.amount }));
}
