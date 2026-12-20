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
export * from "./accounting.js";
export * from "./audit.js";
export * from "./banking.js";
export * from "./branding.js";
export * from "./client-requests.js";
export * from "./enums.js";
export * from "./expenses.js";
export * from "./gst.js";
export * from "./identity.js";
export * from "./inventory.js";
export * from "./masters.js";
export * from "./numbering.js";
export * from "./purchase.js";
export * from "./rbac.js";
export * from "./retention.js";
export * from "./review.js";
export * from "./sales.js";
export * from "./settings.js";
export * from "./statement.js";
export * from "./tenancy.js";
export * from "./users.js";
export * from "./reports.js";
//# sourceMappingURL=index.js.map