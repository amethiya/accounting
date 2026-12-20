import type { ReviewT } from '../../../shared/i18n/index.js';

type DynamicT = (key: string, options?: object) => string;

/** `review.manual_voucher.field.date` is the `review` namespace's `manual_voucher.field.date`; anything else renders as the key. */
export function snapshotLabel(t: ReviewT, labelKey: string): string {
  const key = labelKey.startsWith('review.') ? `review:${labelKey.slice('review.'.length)}` : labelKey;
  return (t as unknown as DynamicT)(key, { defaultValue: labelKey });
}
