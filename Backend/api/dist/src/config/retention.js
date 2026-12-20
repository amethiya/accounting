/**
 * T-4205 D1 (Q-PROC-05 A, Q-FU-03 A): the uploaded-file retention policy, in one place so the product
 * owner's decision is cheap to change. The books themselves are kept 8 years (informational: nothing is
 * deleted for age); a discarded or removed upload's FILE is deleted after 30 days, its rows stay as a tombstone.
 */
export const FILE_PURGE_AFTER_DAYS = 30;
export const BOOKS_RETENTION_YEARS = 8;
export const FILE_PURGE_BATCH = 200;
//# sourceMappingURL=retention.js.map