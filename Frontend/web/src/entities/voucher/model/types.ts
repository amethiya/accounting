import { MANUAL_VOUCHER_TYPES } from '@books/shared';
import type { VoucherType } from '@books/shared';

import type { AnyT } from '../../../shared/i18n/index.js';

/** The types a person may enter by hand, in menu order. The rest come only from their own module. */
export const MANUAL_TYPES: readonly VoucherType[] = MANUAL_VOUCHER_TYPES;

export function isManualType(value: string | null | undefined): value is (typeof MANUAL_VOUCHER_TYPES)[number] {
  return (MANUAL_VOUCHER_TYPES as readonly string[]).includes(value ?? '');
}

/** Where a source-owned voucher links back to, or null when there is no screen for the source yet. */
export function sourceLink(source: { module: string; type: string; id: string | null } | null): string | null {
  if (!source?.id) return null;
  // The Statement screen's detail panel opens from `?panel=<txn id>` (the ticket wrote `?txn=`, which nothing reads).
  if (source.module === 'statement') return `/statement/transactions?panel=${source.id}`;
  return null;
}

type DynamicT = (key: string, options?: object) => string;

/** A source module's display name (`accounting:module.<key>`); an unknown module reads as its raw key. */
export function moduleLabel(t: AnyT, module: string): string {
  return (t as unknown as DynamicT)(`accounting:module.${module}`, { defaultValue: module });
}
