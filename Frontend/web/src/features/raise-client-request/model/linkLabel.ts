import { formatMoney } from '../../../shared/lib/money.js';

/** "INV-0012 · Mehta Traders · ₹1,18,000.00". Money is formatted from the server's decimal string, never parsed to a number. */
export function raiseLinkLabel(parts: { number?: string | null | undefined; party?: string | null | undefined; amount?: string | null | undefined; fallback: string }): string {
  const label = [parts.number, parts.party, parts.amount ? formatMoney(parts.amount) : null].filter(Boolean).join(' · ');
  return label === '' ? parts.fallback : label;
}
