import type { PoolClient } from 'pg';
/** `report_favourites` SQL (T-1701). Every statement carries an explicit company and user on top of forced RLS. */
export declare function listFavourites(client: PoolClient, companyId: string, userId: string): Promise<string[]>;
/** Idempotent: a second call changes nothing and never duplicates. Returns whether a row was inserted. */
export declare function addFavourite(client: PoolClient, companyId: string, userId: string, key: string): Promise<boolean>;
/** Idempotent: deleting a key that is not favourited is not an error. */
export declare function removeFavourite(client: PoolClient, companyId: string, userId: string, key: string): Promise<boolean>;
/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export declare function today(client: PoolClient): Promise<string>;
