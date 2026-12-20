import type { PoolClient } from 'pg';
import type { MembershipKind } from './users.members.repository.js';
/**
 * Data access for `user_invitations` (T-0703), which this module owns. No
 * business rules. Every function takes the caller's client, so the tenant's
 * RLS applies (platform for the public routes and the worker, the company or
 * firm for the authenticated ones).
 *
 * The token is never a parameter here: only its SHA-256 hex (`tokenHash`) is,
 * and no function returns it except `findByTokenHash`'s own lookup key.
 * Table and column names below are fixed strings, never input.
 */
export type InvitationDbStatus = 'pending' | 'accepted' | 'revoked';
export interface InvitationRow {
    id: string;
    scopeType: 'company' | 'ca_firm';
    scopeId: string;
    email: string;
    fullName: string;
    phone: string;
    roleIds: string[];
    locale: string | null;
    tokenHash: string;
    status: InvitationDbStatus;
    expiresAt: Date;
    /** Computed by the database clock: a `pending` invitation past its expiry. */
    isExpired: boolean;
    sendCount: number;
    lastSentAt: Date;
    invitedUserId: string;
    invitedBy: string;
    acceptedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
}
export interface InsertInvitationInput {
    kind: MembershipKind;
    scopeId: string;
    email: string;
    fullName: string;
    phone: string;
    roleIds: string[];
    locale: string | null;
    tokenHash: string;
    ttlHours: number;
    invitedUserId: string;
    invitedBy: string;
}
/** Inserts a pending invitation, or returns null when a pending one for this scope and e-mail already exists (the partial unique index). */
export declare function insertInvitation(client: PoolClient, input: InsertInvitationInput): Promise<InvitationRow | null>;
/** The pending (expired or not) invitation for this e-mail in this scope, if any. */
export declare function findPendingByEmail(client: PoolClient, kind: MembershipKind, scopeId: string, email: string): Promise<InvitationRow | null>;
/** One invitation of a scope, optionally locked FOR UPDATE. */
export declare function findInScope(client: PoolClient, kind: MembershipKind, scopeId: string, invitationId: string, options?: {
    lock?: boolean;
}): Promise<InvitationRow | null>;
export interface ListInvitationsInput {
    kind: MembershipKind;
    scopeId: string;
    status: 'pending' | 'accepted' | 'revoked' | 'all';
    search: string | undefined;
    sortColumn: string;
    sortDir: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listInvitations(client: PoolClient, input: ListInvitationsInput): Promise<{
    rows: InvitationRow[];
    total: number;
}>;
/** Replaces the token and restarts the lifetime (a resend). Only a pending invitation changes; returns it, or null. */
export declare function rotateToken(client: PoolClient, invitationId: string, tokenHash: string, ttlHours: number): Promise<InvitationRow | null>;
export declare function markRevoked(client: PoolClient, invitationId: string, revokedBy: string): Promise<InvitationRow | null>;
/** Single use: flips a pending invitation to accepted; false when it was not pending (a concurrent accept won). */
export declare function markAccepted(client: PoolClient, invitationId: string): Promise<boolean>;
/** Lookup by the token's hash (a unique index), optionally locking the row for the accept transaction. */
export declare function findByTokenHash(client: PoolClient, tokenHash: string, options?: {
    lock?: boolean;
}): Promise<InvitationRow | null>;
/** The worker's read: the invitation by id (RLS: run under a platform session). */
export declare function findById(client: PoolClient, invitationId: string): Promise<InvitationRow | null>;
