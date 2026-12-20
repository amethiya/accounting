function has(permissions, key) {
    return Array.isArray(permissions) ? permissions.includes(key) : permissions.has(key);
}
/** Purchase rate, opening stock rate, unit cost, stock value. */
export function canSeeCost(permissions) {
    return has(permissions, 'accounting.view');
}
/** Sale rate. */
export function canSeeSaleRate(permissions) {
    return has(permissions, 'accounting.view') || has(permissions, 'sales.view');
}
//# sourceMappingURL=value-visibility.js.map