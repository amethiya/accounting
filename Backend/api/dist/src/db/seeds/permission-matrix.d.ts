/** HANDOFF §5.2. Renaming any of these breaks the frontend contract. */
export declare const MODULES: readonly ["company", "users", "roles", "masters", "sales", "purchase", "banking", "statement", "accounting", "inventory", "expenses", "gst", "einvoice", "ewaybill", "reports", "tasks", "imports", "exports", "plans", "branding", "audit", "settings"];
export type Module = (typeof MODULES)[number];
export declare const ACTIONS: readonly ["view", "create", "edit", "delete", "approve", "export", "print", "share"];
export type Action = (typeof ACTIONS)[number];
export type PermissionKey = `${Module}.${Action}`;
/** Every valid combination — seeded exhaustively, as HANDOFF §5.2 requires. */
export declare function allPermissionKeys(): PermissionKey[];
export type ScopeType = 'platform' | 'partner' | 'ca_firm' | 'company';
export interface RoleDefinition {
    slug: string;
    name: string;
    scopeType: ScopeType;
    description: string;
}
/** The 16 system roles, seeded with `is_system = true`: clonable, not editable. */
export declare const SYSTEM_ROLES: RoleDefinition[];
type Grant = 
/** Every action on every module. */
{
    kind: 'all';
}
/** Named actions across named modules. */
 | {
    kind: 'modules';
    modules: readonly Module[];
    actions: readonly Action[];
}
/** Named actions across every module. */
 | {
    kind: 'everyModule';
    actions: readonly Action[];
};
export declare const ROLE_GRANTS: Record<string, Grant[]>;
/**
 * A scoped (§2.4 "S") cell whose limit needs service code that does not exist
 * yet. The key is NOT granted. Each row names the module ticket that must
 * build the limit and then grant the key. No runtime effect: a reviewed list
 * each later ticket reads and closes.
 */
export interface DeferredScopedGrant {
    role: string;
    /** The keys withheld, or a plain description where the item is not a single `<module>.<action>` key. */
    keys: PermissionKey[] | string;
    /** The limit that must exist first. */
    limit: string;
    /** The ticket / module that owns building it. */
    owner: string;
}
/** Q-RPT-01 A (single source in @books/shared, so the web portal checks the same keys): holding both keys is what lets a caller see profit figures (HANDOFF 5.3). Operator and Article lack `reports.export`. */
export declare const PROFIT_FIGURE_KEYS: PermissionKey[];
export declare const DEFERRED_SCOPED_GRANTS: DeferredScopedGrant[];
/** Expand a role's grants into the exact set of permission keys it holds. */
export declare function permissionsForRole(slug: string): PermissionKey[];
/** Sanity check used by the seed and by tests: every role resolves, none is empty. */
export declare function assertMatrixIsComplete(): void;
export {};
