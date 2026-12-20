const ZERO_FIGURE = { value: '0.00', costMissingCount: 0 };
let valuer = null;
export function registerPeriodicStockValuer(next) {
    valuer = next;
}
export async function openingStock(ctx, date) {
    return valuer ? valuer.openingValue(ctx, date) : ZERO_FIGURE;
}
export async function closingStock(ctx, date) {
    return valuer ? valuer.closingValue(ctx, date) : ZERO_FIGURE;
}
/** Memoises figures for one report run (a monthly P&L asks for the same boundary twice). */
export function cachedStock(ctx) {
    const o = new Map();
    const c = new Map();
    const memo = (m, date, load) => {
        let p = m.get(date);
        if (!p) {
            p = load();
            m.set(date, p);
        }
        return p;
    };
    return {
        opening: (date) => memo(o, date, () => openingStock(ctx, date)),
        closing: (date) => memo(c, date, () => closingStock(ctx, date)),
    };
}
//# sourceMappingURL=accounting.stock-valuer.js.map