import type { EntitlementsView } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { planNotice } from './planNotice.js';
import { canOpenFeature } from '../../shared/lib/entitlements.js';

/** T-2202: which single plan message a page shows, and which pages a plan closes. */
const NOW = Date.parse('2026-12-23T00:00:00Z');
const view = (over: Partial<EntitlementsView> = {}): EntitlementsView => ({
  hasPlan: true, planName: 'Firm', state: 'active', readOnly: false, trialEndsAt: null, readOnlyFrom: null, lockedFeatures: [], usage: [], managedBy: 'self', ...over,
});
const meter = (level: 'ok' | 'warning' | 'reached') => ({ key: 'limit.users' as const, used: 9, limit: 10, level });

describe('planNotice', () => {
  it('says nothing without a plan, or while the plan is still unknown', () => {
    expect(planNotice(undefined, '/sales/invoices', true, NOW)).toBeNull();
    expect(planNotice(view({ hasPlan: false, readOnly: true }), '/', true, NOW)).toBeNull();
  });

  it('puts read-only before everything else, for every user', () => {
    expect(planNotice(view({ readOnly: true, lockedFeatures: ['feature.sales'], usage: [meter('reached')] }), '/sales/invoices', false, NOW)).toEqual({ tone: 'danger', key: 'readOnly' });
  });

  it('marks only the pages of a feature that is not included', () => {
    const v = view({ lockedFeatures: ['feature.sales'] });
    expect(planNotice(v, '/sales/invoices', false, NOW)?.key).toBe('notIncluded');
    expect(planNotice(v, '/purchase/bills', false, NOW)).toBeNull();
    expect(planNotice(v, '/salesforce', false, NOW)).toBeNull();
  });

  it('tells trials, late payment and limits only to someone who manages the plan', () => {
    const late = view({ state: 'past_due', readOnlyFrom: '2999-01-01' });
    expect(planNotice(late, '/', true, NOW)).toEqual({ tone: 'warning', key: 'paymentLate', date: '2999-01-01' });
    expect(planNotice(late, '/', false, NOW)).toBeNull();
    expect(planNotice(view({ usage: [meter('warning')] }), '/', true, NOW)?.key).toBe('nearLimit');
    expect(planNotice(view({ usage: [meter('warning'), meter('reached')] }), '/', true, NOW)?.key).toBe('atLimit');
    expect(planNotice(view({ usage: [meter('ok')] }), '/', true, NOW)).toBeNull();
  });

  it('mentions the trial only in its last seven days', () => {
    expect(planNotice(view({ state: 'trialing', trialEndsAt: '2026-12-30T00:00:00.000Z' }), '/', true, NOW)?.key).toBe('trialEnds');
    expect(planNotice(view({ state: 'trialing', trialEndsAt: '2026-12-30T00:00:01.000Z' }), '/', true, NOW)).toBeNull();
  });
});

describe('canOpenFeature', () => {
  it('closes GST figures but keeps old records of other features readable', () => {
    const v = view({ lockedFeatures: ['feature.gst_working', 'feature.sales'] });
    expect(canOpenFeature(v, 'feature.gst_working')).toBe(false);
    expect(canOpenFeature(v, 'feature.sales')).toBe(true);
  });

  it('opens everything it is unsure about', () => {
    expect(canOpenFeature(undefined, 'feature.gst_working')).toBe(true);
    expect(canOpenFeature(view({ lockedFeatures: ['feature.from_a_newer_server'] }), 'feature.from_a_newer_server')).toBe(true);
  });
});
