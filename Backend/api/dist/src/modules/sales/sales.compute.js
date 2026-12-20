import { computeSalesTax, SalesTaxError } from '@books/shared';
import { AppError } from '../../common/errors.js';
/**
 * T-1302: the one place the server calls the shared GST computation. A refusal from the pure
 * function becomes the matching typed error; nothing else is caught here. Money stays in
 * decimal strings end to end (HANDOFF section 9.7).
 */
export function computeForSave(ctx, lines) {
    try {
        return computeSalesTax(ctx, lines);
    }
    catch (err) {
        if (err instanceof SalesTaxError) {
            if (err.reason === 'SALES_DISCOUNT_INVALID')
                throw new AppError('SALES_DISCOUNT_INVALID', { lineNo: Number(err.params.lineNo ?? 0) });
            throw new AppError('SALES_PLACE_OF_SUPPLY_INVALID', { code: String(err.params.code ?? '') });
        }
        throw err;
    }
}
/** `date` plus `days` calendar days, both YYYY-MM-DD (UTC arithmetic on a date string, no clock). */
export function addDaysIso(date, days) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
//# sourceMappingURL=sales.compute.js.map