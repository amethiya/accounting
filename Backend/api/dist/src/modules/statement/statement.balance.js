import { Decimal } from 'decimal.js';
function walk(rows, order, opening, closing) {
    const flagged = new Set();
    let expected = opening;
    let lastWithBalance = null;
    for (const index of order) {
        const row = rows[index];
        const debit = row.debit === null ? new Decimal(0) : new Decimal(row.debit);
        const credit = row.credit === null ? new Decimal(0) : new Decimal(row.credit);
        if (row.balance !== null) {
            const balance = new Decimal(row.balance);
            if (expected !== null && !expected.minus(debit).plus(credit).eq(balance)) {
                flagged.add(index);
            }
            expected = balance;
            lastWithBalance = index;
        }
        else if (expected !== null) {
            expected = expected.minus(debit).plus(credit);
        }
    }
    if (closing !== null && expected !== null && !closing.eq(expected) && lastWithBalance !== null) {
        flagged.add(lastWithBalance);
    }
    return { flagged };
}
export function checkRunningBalance(rows, openingBalance, closingBalance) {
    const opening = openingBalance === null ? null : new Decimal(openingBalance);
    const closing = closingBalance === null ? null : new Decimal(closingBalance);
    const ascendingOrder = rows.map((_, index) => index);
    const descendingOrder = [...ascendingOrder].reverse();
    const ascending = walk(rows, ascendingOrder, opening, closing);
    const descending = walk(rows, descendingOrder, opening, closing);
    const useDescending = descending.flagged.size < ascending.flagged.size;
    const chosen = useDescending ? descending : ascending;
    const withBalance = rows.filter((row) => row.balance !== null).length;
    const check = withBalance < 2 && opening === null ? 'unavailable' : chosen.flagged.size === 0 ? 'ok' : 'mismatch';
    return {
        mismatches: rows.map((_, index) => chosen.flagged.has(index)),
        mismatchCount: chosen.flagged.size,
        check,
        direction: useDescending ? 'descending' : 'ascending',
    };
}
//# sourceMappingURL=statement.balance.js.map