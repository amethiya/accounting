/**
 * Normalised Levenshtein similarity in [0, 1]; 1 = identical (HANDOFF §3.2
 * names this file). Rounded to 4 decimals so a threshold comparison such as
 * `>= 0.88` is not at the mercy of floating-point noise in `1 - d / n`.
 * This is a matching score, never a money value.
 */
export declare function similarity(a: string, b: string): number;
