import { REPORT_KEYS } from '@books/shared';
/**
 * T-1701 D2 - the report registry. `defineReport` keeps the params/run types tied together; `registerReport`
 * throws on a duplicate key at module load. Each later ticket adds a `reports.<group>.definitions.ts` file and
 * one import line in `reports.definitions.ts` (not here: a definition file imports this one, so importing them
 * from here would be a cycle).
 */
const definitions = new Map();
export function defineReport(def) {
    return def;
}
export function registerReport(def) {
    if (definitions.has(def.key))
        throw new Error(`Report "${def.key}" is registered twice.`);
    definitions.set(def.key, def);
}
export function getReport(key) {
    return definitions.get(key);
}
/** Registered definitions in catalogue (D4) order. */
export function listReports() {
    return REPORT_KEYS.flatMap((k) => {
        const d = definitions.get(k);
        return d ? [d] : [];
    });
}
//# sourceMappingURL=reports.registry.js.map