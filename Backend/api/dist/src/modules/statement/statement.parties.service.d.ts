import { type CreateMastersPartyBody, type CreateStatementPartyBody, type ListStatementPartiesQuery, type SettleLedgerBody, type StatementLinkChoice, type MergeStatementPartyBody, type Paginated, type StatementPartyResponse, type UpdateStatementPartyBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as partiesRepo from './statement.parties.repository.js';
import type { Actor } from './statement.types.js';
export declare function listParties(client: PoolClient, companyId: string, query: ListStatementPartiesQuery): Promise<Paginated<StatementPartyResponse>>;
export declare function getParty(client: PoolClient, companyId: string, id: string): Promise<StatementPartyResponse>;
export declare function createParty(client: PoolClient, companyId: string, actor: Actor, body: CreateStatementPartyBody): Promise<StatementPartyResponse>;
/**
 * M2-D16 / T-0804 D4 — makes sure the assignment target ends up linked to a
 * Masters party or settled to a ledger (or is already, and still active).
 * Runs inside the caller's transaction, so any later failure rolls the Masters
 * party, its ledger and the link back together. The server never picks for the
 * user.
 */
export declare function ensureMastersLink(client: PoolClient, companyId: string, actor: Actor, party: partiesRepo.RegisterPartyRow, choice: StatementLinkChoice | undefined, via: 'assign' | 'party_page'): Promise<{
    mode: 'link' | 'create';
    partyId: string;
} | {
    mode: 'ledger';
    ledgerId: string;
} | null>;
/** `POST /statement/parties/:id/masters-party` — the create branch alone, assigning nothing. */
export declare function createMastersParty(client: PoolClient, companyId: string, actor: Actor, id: string, body: CreateMastersPartyBody): Promise<StatementPartyResponse>;
export declare function updateParty(client: PoolClient, companyId: string, actor: Actor, id: string, body: UpdateStatementPartyBody): Promise<StatementPartyResponse>;
/** `PUT /statement/parties/:id/ledger` — settles the party to a ledger, or unsettles it (`ledgerId: null`) (T-0804 D5). */
export declare function settleLedger(client: PoolClient, companyId: string, actor: Actor, id: string, body: SettleLedgerBody): Promise<StatementPartyResponse>;
export declare function mergeParty(client: PoolClient, companyId: string, actor: Actor, sourceId: string, body: MergeStatementPartyBody): Promise<StatementPartyResponse>;
