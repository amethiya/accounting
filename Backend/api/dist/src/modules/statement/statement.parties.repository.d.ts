import type { PoolClient } from 'pg';
import type { RegisterAlias, RegisterParty } from './statement.detection.js';
/** Data access for `statement_parties` and `statement_party_aliases` (T-0402). Data access only. */
export declare function listActiveRegisterParties(client: PoolClient, companyId: string): Promise<RegisterParty[]>;
/** Aliases of ACTIVE parties only — a merged party's aliases live on its survivor (T-0403). */
export declare function listActiveAliases(client: PoolClient, companyId: string): Promise<RegisterAlias[]>;
export interface InsertRegisterPartyInput {
    companyId: string;
    name: string;
    nameKey: string;
    /** The linked Masters party, if any. */
    partyId: string | null;
    /** Defaults to `auto` when `partyId` is set (the worker's exact-match auto-link). */
    linkSource?: 'auto' | 'user' | 'created';
    origin: 'detected' | 'manual';
}
export declare function insertRegisterParty(client: PoolClient, input: InsertRegisterPartyInput): Promise<string>;
export interface InsertAliasInput {
    companyId: string;
    statementPartyId: string;
    aliasKey: string;
    sampleRaw: string;
    origin: 'detected' | 'manual' | 'rename' | 'merge';
}
export declare function insertAlias(client: PoolClient, input: InsertAliasInput): Promise<void>;
export interface RegisterPartyRow {
    id: string;
    name: string;
    nameKey: string;
    partyId: string | null;
    /** T-0804: the ledger the party settles to; never set together with `partyId`. */
    ledgerId: string | null;
    linkSource: 'auto' | 'user' | 'created' | null;
    origin: 'detected' | 'manual';
    status: 'active' | 'merged';
    mergedIntoId: string | null;
}
/** `lock` takes a row lock for the rest of the transaction (merge, rename, link). */
export declare function findRegisterPartyById(client: PoolClient, companyId: string, id: string, lock?: boolean): Promise<RegisterPartyRow | null>;
/** The ACTIVE statement party linked to a Masters party, if any. */
export declare function findActiveByMastersParty(client: PoolClient, companyId: string, mastersPartyId: string, excludeId?: string): Promise<RegisterPartyRow | null>;
/** An ACTIVE party (other than `excludeId`) whose key, or any alias key, equals `key`. */
export declare function findKeyOwner(client: PoolClient, companyId: string, key: string, excludeId?: string): Promise<{
    id: string;
    name: string;
} | null>;
export declare function aliasKeyExists(client: PoolClient, companyId: string, aliasKey: string): Promise<boolean>;
export declare function listAliasSamples(client: PoolClient, companyId: string, statementPartyId: string, limit: number): Promise<string[]>;
export declare function updatePartyName(client: PoolClient, companyId: string, id: string, name: string, nameKey: string): Promise<void>;
export declare function setPartyLink(client: PoolClient, companyId: string, id: string, mastersPartyId: string | null, linkSource: 'auto' | 'user' | 'created' | null): Promise<void>;
/** T-0804: settle (a ledger id) or unsettle (null). `link_source` stays NULL: it belongs to the Masters-party link (CHECK in migration 0007). */
export declare function setPartyLedger(client: PoolClient, companyId: string, id: string, ledgerId: string | null): Promise<void>;
export declare function repointAliases(client: PoolClient, companyId: string, fromId: string, toId: string): Promise<number>;
export declare function markPartyMerged(client: PoolClient, companyId: string, id: string, intoId: string): Promise<void>;
export interface PartyListRow extends RegisterPartyRow {
    createdAt: string;
    updatedAt: string;
    linkedName: string | null;
    linkedType: 'customer' | 'supplier' | 'both' | null;
    linkedLedgerName: string | null;
    linkedLedgerGroupName: string | null;
    unassignedCount: number;
    assignedCount: number;
    purchaseTotal: string;
    salesTotal: string;
    hasPurchase: boolean;
    hasSales: boolean;
}
export declare function findPartyWithCounts(client: PoolClient, companyId: string, id: string): Promise<PartyListRow | null>;
export interface ListPartiesFilter {
    companyId: string;
    status: 'active' | 'merged' | 'all';
    search?: string;
    hasUnassigned?: boolean;
    hasAssigned?: boolean;
    linked?: boolean;
    page: number;
    pageSize: number;
    /** Whitelisted by the service. */
    sortColumn: 'name' | 'unassigned_count' | 'assigned_count';
    sortDir: 'asc' | 'desc';
}
export declare function listPartiesWithCounts(client: PoolClient, filter: ListPartiesFilter): Promise<{
    rows: PartyListRow[];
    total: number;
}>;
