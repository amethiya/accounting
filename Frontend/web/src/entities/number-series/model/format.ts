import { GST_DOCUMENT_NUMBER_MAX } from '@books/shared';

/**
 * The shape the server issues (`{PREFIX}/{FY}/{SEQ}`, Q-NUM-01 A), used ONLY for the live preview
 * while typing. The server's `nextNumber` and `NUMBERING_NUMBER_TOO_LONG` stay the authority.
 * The counter is a digit string, never a number (T-0902: bigint on the wire).
 */
export function formatSeriesNumber(prefix: string, token: string, sequence: string, padWidth: number): string {
  return `${prefix}/${token}/${sequence.padStart(padWidth, '0')}`;
}

/** Length of the longest number the series would issue: the wider of the padding and the start counter. */
export function seriesNumberLength(prefix: string, token: string, startValue: string, padWidth: number): number {
  return prefix.length + 1 + token.length + 1 + Math.max(padWidth, startValue.length);
}

export function exceedsLimit(length: number, maxLength: number | null): boolean {
  return maxLength !== null && length > maxLength;
}

export const GST_LIMIT = GST_DOCUMENT_NUMBER_MAX;

export const START_DIGITS = /^[0-9]*$/;

type DynamicT = (key: string, options?: object) => string;

/** The series' display name. The server sends the registry's `labelKey` (a full `settings:` key); an unknown one shows the series key. */
export function seriesLabel(t: unknown, labelKey: string, seriesKey: string): string {
  return (t as DynamicT)(labelKey, { defaultValue: seriesKey });
}
