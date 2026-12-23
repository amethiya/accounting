import type { PoolClient } from 'pg';

import * as repo from './sales.tds.repository.js';

/**
 * T-4901 - the tds module's read-only window onto posted sales invoices. The amount includes GST, less posted credit notes on the invoice.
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

/** T-5502: value before GST by invoice id. */
export async function getTaxableTotals(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  return new Map((await repo.listTaxableTotals(client, companyId, ids)).map((r) => [r.id, r.taxable]));
}
