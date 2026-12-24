import type { LotPick, LotPickView } from '@books/shared';

import { formatQuantity, sumMoney } from './money.js';
import { i18n, reasonText } from '../i18n/index.js';

/** A saved line's batches as the form holds them. */
export const lotsFromView = (lots: readonly LotPickView[] | undefined): LotPick[] => (lots ?? []).map((l) => ({ code: l.code, expiryOn: l.expiryOn, quantity: formatQuantity(l.quantity).replace(/,/g, '') }));

/** The part of a line's request that carries its batches; nothing when none were chosen. */
export const lotsBody = (lots: LotPick[]): { lots?: LotPick[] } => (lots.length > 0 ? { lots } : {});

export const lotsTotal = (lots: ReadonlyArray<{ quantity: string }>): string => sumMoney(lots.map((l) => l.quantity || '0'));

/** The words for a warning about batches, or null when the warning is about something else. */
export function lotWarningText(code: string, params: Record<string, string | number | null | undefined> = {}): string | null {
  const known = Object.fromEntries(Object.entries(params).filter((e): e is [string, string | number] => e[1] !== null && e[1] !== undefined));
  if (code === 'STOCK_LOT_MISSING') return i18n.t('common:lots.missing', { item: String(known['item'] ?? ''), quantity: formatQuantity(String(known['quantity'] ?? '0')) });
  if (code === 'STOCK_LOT_PROBLEM') return reasonText(String(known['reason'] ?? ''), known);
  return null;
}
