import { type ClientRequestLink, type ClientRequestLinkSummary } from '@books/shared';
import type { ClientRequestCtx } from './client-requests.types.js';
/**
 * T-1801 D5/D6 - the optional linked item of a `query` or `question`: a review document type or a voucher.
 * Validation goes through the review adapter (`load`, no lock) or the accounting module's public voucher read; a
 * label snapshot is stored so lists never join other modules. Visibility is fail-closed: a request linked to an
 * item is visible only to a caller who holds the item's module `.view`.
 */
export declare const VOUCHER_LINK_TYPE = "voucher";
/** The permission module whose `.view` gates a link type, or null for a type this module does not know. */
export declare function linkModuleOf(type: string): string | null;
/** Every link type the caller may see (they hold its module `.view`); used by the list filter and `canSee`. */
export declare function visibleLinkTypes(ctx: Pick<ClientRequestCtx, 'permissions'>): string[];
/** D6: an unlinked request needs only `tasks.view`; a linked one also needs the item's module `.view`. */
export declare function canSeeLink(ctx: Pick<ClientRequestCtx, 'permissions'>, linkType: string | null): boolean;
/**
 * Resolves and validates a link for a new request. `type_unknown` for a type that is not a reviewable document type
 * or `voucher`; `not_found` when the item does not exist for this company or the caller cannot view its module
 * (the same answer, so the check does not reveal what exists).
 */
export declare function resolveLink(ctx: ClientRequestCtx, link: ClientRequestLink): Promise<ClientRequestLinkSummary>;
