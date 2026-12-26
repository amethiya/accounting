/**
 * A journal entry prefilled by another screen (T-4214 D4: "Settle balance" with a write-off journal). It travels in the route state of
 * `/accounting/vouchers/new`; the entry form reads it as its starting values, so nothing about posting or review changes.
 */
export interface JournalPrefill {
  date: string;
  narration: string;
  /** Debit and credit are canonical decimal strings; one side per line. */
  lines: { ledger: { id: string; name: string; groupName: string }; debit: string; credit: string; narration?: string | undefined; costCentreId?: string | undefined }[];
  reference?: string | undefined;
  referenceDate?: string | undefined;
}

/** Where the settled document is, so the posted journal can point the user at the On account page to match it. */
export interface JournalSettleContext {
  partyId: string;
  documentNumber: string;
}

/** The route state a settle-balance journal navigation carries. */
export interface JournalPrefillState {
  prefill?: JournalPrefill | undefined;
  settle?: JournalSettleContext | undefined;
}

/** Reads the route state defensively: anything that is not the expected shape is ignored (the form then starts blank). */
export function readJournalPrefillState(state: unknown): JournalPrefillState {
  if (typeof state !== 'object' || state === null) return {};
  const raw = state as { prefill?: unknown; settle?: unknown };
  const p = raw.prefill as Partial<JournalPrefill> | undefined;
  const s = raw.settle as Partial<JournalSettleContext> | undefined;
  const prefill =
    p && typeof p.date === 'string' && typeof p.narration === 'string' && Array.isArray(p.lines) && p.lines.every((l) => l && typeof l.debit === 'string' && typeof l.credit === 'string' && l.ledger && typeof l.ledger.id === 'string')
      ? (p as JournalPrefill)
      : undefined;
  const settle = s && typeof s.partyId === 'string' && typeof s.documentNumber === 'string' ? (s as JournalSettleContext) : undefined;
  return { prefill, settle };
}
