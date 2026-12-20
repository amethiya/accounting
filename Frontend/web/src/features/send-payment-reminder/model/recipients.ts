import { REMINDER_MAX_RECIPIENTS } from '@books/shared';

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

export const isEmail = (value: string): boolean => value.length <= 254 && EMAIL.test(value);

export type AddRecipientResult = { ok: true; list: string[] } | { ok: false; problem: 'invalid' | 'duplicate' | 'tooMany' };

/** Adds one typed address: lower-cased, validated, no duplicates, at most 5 (T-1712 D3). */
export function addRecipient(list: readonly string[], raw: string): AddRecipientResult {
  const value = raw.trim().toLowerCase();
  if (!isEmail(value)) return { ok: false, problem: 'invalid' };
  if (list.includes(value)) return { ok: false, problem: 'duplicate' };
  if (list.length >= REMINDER_MAX_RECIPIENTS) return { ok: false, problem: 'tooMany' };
  return { ok: true, list: [...list, value] };
}
