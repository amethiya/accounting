import type { OutstandingSide, PaymentUserRef } from '@books/shared';
import type { PoolClient } from 'pg';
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
export declare function requireParty(client: PoolClient, companyId: string, partyId: string, side: OutstandingSide): Promise<PaymentParty>;
/** Party names by id (any status: an old reminder keeps showing the name of a since-deactivated party). */
export declare function partyNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>>;
/** `{ userId, fullName }` for each id; an unknown id (cannot happen: FK) falls back to an empty name. */
export declare function userRefs(ids: string[]): Promise<Map<string, PaymentUserRef>>;
export declare const refOf: (refs: Map<string, PaymentUserRef>, userId: string) => PaymentUserRef;
