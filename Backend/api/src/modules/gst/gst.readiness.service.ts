import {
  READINESS_SAMPLE_MAX,
  READINESS_SEVERITY,
  gstinChecksumValid,
  resolveUqc,
  type GstReadinessView,
  type ReadinessCheck,
  type ReadinessCode,
  type ReadinessSample,
} from '@books/shared';

import { isZeroLine, type Gstr1Working, type OutwardDocument } from './gst.gstr1.compute.js';
import { buildGstr1Working } from './gst.gstr1.working.js';
import { assertValidPeriod } from './gst.settings.service.js';
import type { GstSource } from './gst.source.js';
import type { GstCtx } from './gst.types.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1902 D8 - the readiness checks: everything that would make the offline tool reject the file, found up front.
 * Errors do not block the working or the export; nothing is silently dropped.
 */

const MAX_INVOICE_NUMBER = 16; // Q-GST-12 A

class Bucket {
  readonly keys = new Set<string>();
  readonly sample: ReadinessSample[] = [];
  add(key: string, sample: ReadinessSample): void {
    if (this.keys.has(key)) return;
    this.keys.add(key);
    if (this.sample.length < READINESS_SAMPLE_MAX) this.sample.push(sample);
  }
}

const docSample = (d: OutwardDocument, detail: string | null): ReadinessSample => ({
  kind: d.shop ? 'shop' : d.docType === 'credit_note' ? 'credit_note' : 'sales_invoice',
  id: d.id,
  label: d.number ?? d.id,
  date: d.date,
  detail,
});

const toCheck = (code: ReadinessCode, b: Bucket): ReadinessCheck => ({ code, severity: READINESS_SEVERITY[code], count: b.keys.size, sample: b.sample });

export function computeChecks(source: GstSource, working: Gstr1Working): ReadinessCheck[] {
  const { input, settings } = source;
  const lateIds = new Set(working.lateCreditNotes.map((l) => l.document.id));
  const docs = input.documents.filter((d) => d.status === 'posted' && !lateIds.has(d.id));
  const minDigits = Number(input.ruleAsOf(settings.aatoBand === 'above_5cr' ? 'hsn_min_digits_above_5cr' : 'hsn_min_digits_upto_5cr', input.range.to));

  const hsnMissing = new Bucket();
  const tooLong = new Bucket();
  const gstinInvalid = new Bucket();
  const hsnShort = new Bucket();
  const unitUnmapped = new Bucket();
  const unclassified = new Bucket();
  const late = new Bucket();
  const otherTerritory = new Bucket();
  const shopGstin = new Bucket();
  const shopNumber = new Bucket();

  for (const d of docs) {
    if (d.shop && !d.shop.gstin) shopGstin.add(d.shop.id, { kind: 'shop', id: d.shop.id, label: d.shop.name, date: null, detail: null });
    if (d.shop && d.number === null) shopNumber.add(d.id, { ...docSample(d, d.shop.name), label: d.shop.name });
    if (d.number && d.number.length > MAX_INVOICE_NUMBER) tooLong.add(d.id, docSample(d, `${d.number.length} characters`));
    if (d.customerGstin && !gstinChecksumValid(d.customerGstin)) gstinInvalid.add(d.id, docSample(d, d.customerGstin));
    if (d.placeOfSupply === '97') otherTerritory.add(d.id, docSample(d, null));
    for (const l of d.lines) {
      const code = (l.hsnCode ?? '').trim();
      if (code === '') hsnMissing.add(d.id, docSample(d, l.itemName));
      else if (code.length < minDigits) hsnShort.add(d.id, docSample(d, `${l.itemName}: ${code}`));
      if (l.itemType === 'goods' && l.quantity !== null && resolveUqc(l.unit, input.unitMappings, input.uqcCodes).source === 'fallback') {
        const unit = l.unit.trim().toUpperCase();
        unitUnmapped.add(unit, { kind: 'unit', id: null, label: unit, date: null, detail: null });
      }
      if (d.placeOfSupply !== '96' && isZeroLine(l) && !input.classifications.has(l.taxRateId)) {
        unclassified.add(l.taxRateId, { kind: 'tax_rate', id: l.taxRateId, label: source.zeroRateNames.get(l.taxRateId) ?? '0%', date: null, detail: null });
      }
    }
  }
  for (const l of working.lateCreditNotes) late.add(l.document.id, docSample(l.document, l.deadline));

  const pending = new Bucket();
  for (let i = 0; i < source.unposted; i += 1) pending.keys.add(String(i));
  const advances = new Bucket();
  for (const r of source.advanceIssues.unreported) advances.add(r.id, { kind: 'voucher', id: r.id, label: r.label, date: r.date, detail: r.party });
  const advanceNotUsed = new Bucket();
  for (const a of source.advanceIssues.toUse) advanceNotUsed.add(a.id, { kind: 'advance', id: a.id, label: a.label, date: a.date, detail: a.party });

  const all: ReadinessCheck[] = [
    toCheck('hsn_missing', hsnMissing),
    toCheck('invoice_number_too_long', tooLong),
    toCheck('customer_gstin_invalid', gstinInvalid),
    toCheck('shop_gstin_missing', shopGstin),
    toCheck('hsn_too_short', hsnShort),
    toCheck('unit_unmapped', unitUnmapped),
    toCheck('unclassified_zero_rate', unclassified),
    toCheck('late_credit_note', late),
    toCheck('advance_not_used', advanceNotUsed),
    toCheck('shop_number_missing', shopNumber),
    toCheck('pending_documents', pending),
    toCheck('pos_other_territory', otherTerritory),
    toCheck('advances_not_reported', advances),
  ];
  return all.filter((c) => c.count > 0);
}

/** `GET /gst/readiness`. Works for an unregistered company: only the registration check is returned. */
export async function getReadiness(ctx: GstCtx, period: string): Promise<GstReadinessView> {
  assertValidPeriod(period);
  const profile = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const company = { gstin: profile.gstin, stateCode: profile.stateCode, legalName: profile.name };
  if (!profile.gstin || !profile.stateCode) {
    return {
      period,
      registered: false,
      company,
      checks: [{ code: 'company_not_registered', severity: READINESS_SEVERITY.company_not_registered, count: 1, sample: [] }],
    };
  }
  const { source, working } = await buildGstr1Working(ctx, period);
  return { period, registered: true, company, checks: computeChecks(source, working) };
}
