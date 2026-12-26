import { periodRange } from '@books/shared';
import type { ReadinessCheck, ReadinessSample } from '@books/shared';

export interface ReadinessFix {
  /** Stable key for React lists. */
  key: string;
  to: string;
  /** The document number, unit or rate name the link opens; absent for a single "Fix" link. */
  label: string | null;
}

/** A link to one thing a readiness check flagged, or `null` when it has no page of its own. */
function sampleLink(sample: ReadinessSample): string | null {
  switch (sample.kind) {
    case 'sales_invoice':
      return sample.id ? `/sales/invoices/${sample.id}` : null;
    case 'credit_note':
      return sample.id ? `/sales/credit-notes/${sample.id}` : null;
    case 'tax_rate':
      return '/gst/settings#zero-rates';
    case 'unit':
      return '/gst/settings#units';
    case 'item':
      return sample.id ? `/inventory/items?panel=${sample.id}` : '/inventory/items';
    case 'voucher':
    case 'advance':
      return '/gst/advances';
    case 'shop':
      return '/online-sales';
    default:
      return null;
  }
}

/** Where "Fix" goes for one check (T-1911 D3): the documents, the settings anchors, or the draft list for the period. */
export function readinessFixes(check: ReadinessCheck, period: string): ReadinessFix[] {
  if (check.code === 'pending_documents') {
    const { from, to } = periodRange(period);
    return [{ key: 'drafts', to: `/sales/invoices?status=draft&from=${from}&to=${to}`, label: null }];
  }
  if (check.code === 'unit_unmapped') return [{ key: 'units', to: '/gst/settings#units', label: null }];
  if (check.code === 'unclassified_zero_rate') return [{ key: 'zero', to: '/gst/settings#zero-rates', label: null }];
  if (check.code === 'advances_not_reported' || check.code === 'advance_not_used') return [{ key: 'advances', to: '/gst/advances', label: null }];
  if (check.code === 'company_not_registered') return [{ key: 'company', to: '/settings/company', label: null }];
  const out: ReadinessFix[] = [];
  const seen = new Set<string>();
  for (const sample of check.sample) {
    const to = sampleLink(sample);
    if (!to || seen.has(to)) continue;
    seen.add(to);
    out.push({ key: to, to, label: sample.label });
  }
  return out;
}
