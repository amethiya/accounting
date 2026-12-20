export function visibleSummary(row, tenancy) {
    if (tenancy.scopeType !== 'platform' || row.companyId === null) {
        return { summary: row.summary, detailsHidden: false };
    }
    const original = row.summary;
    const names = [];
    const add = (name) => {
        if (typeof name === 'string' && !names.includes(name))
            names.push(name);
    };
    if (original && Array.isArray(original.changedFields))
        original.changedFields.forEach(add);
    // A `changes` map or list also names its fields; the names are kept, the values are not.
    const changes = original?.changes;
    if (Array.isArray(changes)) {
        changes.forEach((c) => add(c && typeof c === 'object' ? (c.key ?? c.field) : undefined));
    }
    else if (changes && typeof changes === 'object') {
        Object.keys(changes).forEach(add);
    }
    return { summary: names.length > 0 ? { changedFields: names } : {}, detailsHidden: true };
}
//# sourceMappingURL=audit.visibility.js.map