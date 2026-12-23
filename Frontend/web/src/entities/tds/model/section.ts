import { tdsNoPanRate, tdsPayeeClassOf } from '@books/shared';
import type { TdsKind, TdsSection } from '@books/shared';

/** The payment types to offer: the right tax, and for a known PAN not the contract type meant for the other kind of payee. */
export function sectionsFor(all: readonly TdsSection[], kind: TdsKind, pan: string | null): TdsSection[] {
  const holder = tdsPayeeClassOf(pan);
  return all.filter((s) => s.kind === kind && (s.payeeClass === 'any' || holder === null || s.payeeClass === holder));
}

/** What the server will charge, for the preview: the section's rate, or the higher one without a PAN. */
export function previewRate(section: TdsSection, pan: string | null): string {
  return tdsPayeeClassOf(pan) === null ? tdsNoPanRate(section.kind, section.rate, section.noPanFloor) : section.rate;
}
