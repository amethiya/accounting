/**
 * Every table in the system, re-exported for Drizzle's schema inference and for
 * `drizzle-kit`. One file per domain; add the new domain's export here.
 *
 * Imports inside this directory carry a `.ts` extension, unlike the rest of the
 * codebase, which uses `.js`. drizzle-kit (0.30.6) transpiles these files to
 * CommonJS and loads them through Node's CJS `require`, which does not remap a
 * `.js` specifier onto a `.ts` file — `pnpm db:generate` fails with
 * `Cannot find module './audit.js'`. Node's CJS resolver does load an exact
 * `./enums.ts` path, so `.ts` specifiers keep drizzle-kit working. The compiler
 * stays on NodeNext: `rewriteRelativeImportExtensions` (tsconfig.json) rewrites
 * these back to `.js` on emit, so `dist/` resolves under a real Node ESM
 * loader. Do not drop the extension — NodeNext rejects it (TS2835).
 *
 * Phase 3 adds the accounting core (financial years, ledgers, vouchers,
 * voucher lines) — and only the `accounting` module may write to it (HANDOFF §3.1).
 */
export * from './accounting.ts';
export * from './audit.ts';
export * from './banking.ts';
export * from './branding.ts';
export * from './client-requests.ts';
export * from './customer-portal.ts';
export * from './documents.ts';
export * from './firm-fees.ts';
export * from './ca-format.ts';
export * from './tasks.ts';
export * from './enums.ts';
export * from './expenses.ts';
export * from './gst.ts';
export * from './dashboard.ts';
export * from './identity.ts';
export * from './imports.ts';
export * from './inventory.ts';
export * from './masters.ts';
export * from './notifications.ts';
export * from './numbering.ts';
export * from './purchase.ts';
export * from './rbac.ts';
export * from './retention.ts';
export * from './review.ts';
export * from './sales.ts';
export * from './settings.ts';
export * from './sign-offs.ts';
export * from './statement.ts';
export * from './tds.ts';
export * from './subscriptions.ts';
export * from './tenancy.ts';
export * from './users.ts';
export * from './reports.ts';
export * from './support.ts';
export * from './website-leads.ts';
