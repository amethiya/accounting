import { distance } from 'fastest-levenshtein';
/**
 * Normalised Levenshtein similarity in [0, 1]; 1 = identical (HANDOFF §3.2
 * names this file). Rounded to 4 decimals so a threshold comparison such as
 * `>= 0.88` is not at the mercy of floating-point noise in `1 - d / n`.
 * This is a matching score, never a money value.
 */
export function similarity(a, b) {
    if (a === b)
        return 1;
    const longest = Math.max(a.length, b.length);
    if (longest === 0)
        return 1;
    return Math.round((1 - distance(a, b) / longest) * 10_000) / 10_000;
}
//# sourceMappingURL=fuzzy.js.map