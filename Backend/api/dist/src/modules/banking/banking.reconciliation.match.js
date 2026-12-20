import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';
/** Upper-case alphanumerics only. */
const normalise = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const MIN_TOKEN = 4;
const DAY_MS = 86_400_000;
function dayNumber(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}
/** Whole tokens of a line's reference and narration (split on anything that is not a letter or digit), plus the whole normalised reference. */
function lineTokens(line) {
    const out = new Set();
    for (const text of [line.reference, line.narration]) {
        if (!text)
            continue;
        for (const t of text.toUpperCase().split(/[^A-Z0-9]+/))
            if (t.length > 0)
                out.add(t);
    }
    if (line.reference)
        out.add(normalise(line.reference));
    return out;
}
function bookTokens(book) {
    const out = new Set();
    for (const r of book.references) {
        if (!r)
            continue;
        const n = normalise(r);
        if (n.length >= MIN_TOKEN)
            out.add(n);
    }
    return [...out];
}
const referenceTest = (b, l) => {
    if (!b.amount.eq(l.amount))
        return false;
    const gap = l.day - b.day;
    if (gap < -3 || gap > 45)
        return false;
    return b.tokens.some((t) => l.tokens.has(t));
};
const amountDateTest = (b, l) => b.amount.eq(l.amount) && Math.abs(l.day - b.day) <= 7;
export function autoMatch(books, lines) {
    let leftBooks = books.map((book) => ({ book, tokens: bookTokens(book), day: dayNumber(book.date), amount: new Decimal(book.amount) }));
    let leftLines = lines.map((line) => ({ line, tokens: lineTokens(line), day: dayNumber(line.date), amount: new Decimal(line.amount) }));
    const proposals = [];
    const ambiguous = new Set();
    const pass = (rule, test) => {
        const candidatesOfBook = new Map();
        const candidatesOfLine = new Map();
        for (const b of leftBooks) {
            for (const l of leftLines) {
                if (!test(b, l))
                    continue;
                (candidatesOfBook.get(b.book.voucherId) ?? candidatesOfBook.set(b.book.voucherId, []).get(b.book.voucherId)).push(l);
                (candidatesOfLine.get(l.line.txnId) ?? candidatesOfLine.set(l.line.txnId, []).get(l.line.txnId)).push(b);
            }
        }
        const usedBooks = new Set();
        const usedLines = new Set();
        for (const b of leftBooks) {
            const cands = candidatesOfBook.get(b.book.voucherId) ?? [];
            if (cands.length === 0)
                continue;
            const only = cands.length === 1 ? cands[0] : null;
            if (only && (candidatesOfLine.get(only.line.txnId)?.length ?? 0) === 1) {
                proposals.push({ voucherId: b.book.voucherId, txnId: only.line.txnId, rule, dayGap: Math.abs(only.day - b.day) });
                usedBooks.add(b.book.voucherId);
                usedLines.add(only.line.txnId);
            }
            else {
                ambiguous.add(`b:${b.book.voucherId}`);
                for (const c of cands)
                    ambiguous.add(`l:${c.line.txnId}`);
            }
        }
        leftBooks = leftBooks.filter((b) => !usedBooks.has(b.book.voucherId));
        leftLines = leftLines.filter((l) => !usedLines.has(l.line.txnId));
    };
    pass('reference', referenceTest);
    pass('amount_date', amountDateTest);
    // Whatever a later pass matched is no longer ambiguous.
    for (const p of proposals) {
        ambiguous.delete(`b:${p.voucherId}`);
        ambiguous.delete(`l:${p.txnId}`);
    }
    return { proposals, ambiguousCount: ambiguous.size, token: tokenOf(proposals) };
}
/** SHA-256 of the sorted pairs: what the user previewed is what a confirmation must still produce. */
export function tokenOf(proposals) {
    const pairs = proposals.map((p) => `${p.voucherId}:${p.txnId}`).sort();
    return createHash('sha256').update(pairs.join('\n')).digest('hex');
}
//# sourceMappingURL=banking.reconciliation.match.js.map