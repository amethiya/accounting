/** "1234567.5" -> "12,34,567.50" (no symbol: the column header carries the currency). */
export declare function formatAmount(amount: string): string;
/** "1234567.5" -> "₹12,34,567.50". */
export declare function formatRupees(amount: string): string;
/** A rate or price: at least 2, at most 4 decimals. */
export declare function formatRate(amount: string): string;
/** A quantity: up to 4 decimals, trailing zeros trimmed. */
export declare function formatQuantity(amount: string): string;
/** "18.0000" -> "18%". */
export declare function formatPercent(amount: string): string;
/** "2026-04-05" -> "05-04-2026". Anything else is returned unchanged. */
export declare function formatDate(iso: string | null | undefined): string;
