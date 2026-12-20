import { AppError } from '../../common/errors.js';
/**
 * SQLSTATE -> typed reason for the one accounting guard that fires on a write
 * to `companies` (T-0704 D8). `BKA06` is raised by the `companies_fy_month_guard`
 * trigger (migration 0011) when `financial_year_start_month` changes after a
 * financial year exists. Tenancy maps it here rather than importing the
 * accounting module's error mapper (HANDOFF §3.1); the rule itself stays in
 * the database. Any other error is rethrown unchanged.
 */
export async function withCompanyDbErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        if (err instanceof AppError)
            throw err;
        if (err && typeof err === 'object' && err.code === 'BKA06') {
            throw new AppError('ACCOUNTING_FY_START_LOCKED', undefined, { cause: err });
        }
        throw err;
    }
}
//# sourceMappingURL=tenancy.errors.js.map