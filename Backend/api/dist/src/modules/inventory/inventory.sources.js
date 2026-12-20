const registry = new Map();
export function registerStockSource(sourceType, def) {
    const existing = registry.get(sourceType);
    if (existing && existing.ownerModule !== def.ownerModule) {
        throw new Error(`Stock source "${sourceType}" is already owned by "${existing.ownerModule}".`);
    }
    registry.set(sourceType, def);
}
export function getStockSource(sourceType) {
    return registry.get(sourceType);
}
// The two document types M14 owns (T-1204 registers their number lookups).
registerStockSource('stock_transfer', { ownerModule: 'inventory' });
registerStockSource('stock_adjustment', { ownerModule: 'inventory' });
//# sourceMappingURL=inventory.sources.js.map