import type { AuditDiffRow } from '@books/shared';
/** Display text for one value: primitives via `String()`, structures as compact JSON, truncated at 500 chars. */
export declare function displayValue(value: unknown): string | null;
export declare function diffOf(summary: Record<string, unknown> | null | undefined): AuditDiffRow[];
