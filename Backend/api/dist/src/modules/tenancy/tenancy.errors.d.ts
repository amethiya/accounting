/**
 * SQLSTATE -> typed reason for the one accounting guard that fires on a write
 * to `companies` (T-0704 D8). `BKA06` is raised by the `companies_fy_month_guard`
 * trigger (migration 0011) when `financial_year_start_month` changes after a
 * financial year exists. Tenancy maps it here rather than importing the
 * accounting module's error mapper (HANDOFF §3.1); the rule itself stays in
 * the database. Any other error is rethrown unchanged.
 */
export declare function withCompanyDbErrors<T>(fn: () => Promise<T>): Promise<T>;
