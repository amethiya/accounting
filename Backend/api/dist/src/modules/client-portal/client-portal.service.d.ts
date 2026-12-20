import { type ClientHomeView } from '@books/shared';
import type { ClientRequestCtx } from '../client-requests/client-requests.types.js';
/**
 * T-1804 - the client home summary. A read-only composition over the public service interfaces of review,
 * client-requests, settings and tenancy; it owns no table. Each section is computed only when the caller holds its
 * keys (fail closed, `null` otherwise); activity items are filtered per item by the owning service (D1, D4).
 */
export declare function home(ctx: ClientRequestCtx): Promise<ClientHomeView>;
