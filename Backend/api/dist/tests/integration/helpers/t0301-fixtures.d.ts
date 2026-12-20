import type { FastifyInstance } from 'fastify';
/**
 * Shared, tiny fixture helpers for the T-0301 (masters) test suites —
 * mirrors the local `login()` every T-0209 file already redefines for
 * itself, but factored out once here because ~14 new masters test files
 * would otherwise each hand-copy it (unlike the three-file T-0209 suite this
 * pattern started in).
 */
export declare function loginAs(app: FastifyInstance, slug: string): Promise<string>;
/** GET a masters list resource, scoped to `companyId`, filtered by `search`, and returns the first row's `id` — or `undefined`. Used to look up a provisioned system row (e.g. the "Sundry Debtors" ledger group) by name without hand-copying its id. */
export declare function findMasterIdByExactName(app: FastifyInstance, token: string, companyId: string, resource: string, name: string): Promise<string | undefined>;
