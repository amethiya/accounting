import { type GstSettingsView } from '@books/shared';
import type { Gstr1Input } from './gst.gstr1.compute.js';
import type { GstCtx, RuleRow } from './gst.types.js';
/**
 * T-1902 D1/D9 - gathers everything one GSTR-1 computation needs: approved outward documents (through the sales
 * SERVICE), the effective-dated rules, the company's 0 % classifications and unit mappings, and HSN descriptions
 * (through the masters SERVICE). Read-only. Every query is company-scoped by the callee.
 */
export declare function ruleResolver(all: RuleRow[]): Gstr1Input['ruleAsOf'];
export interface GstSource {
    input: Gstr1Input;
    settings: GstSettingsView;
    unposted: number;
    /** Stored 0 % classifications are in `input.classifications`; names of the company's 0 % rates for readiness samples. */
    zeroRateNames: Map<string, string>;
}
export declare function loadGstSource(ctx: GstCtx, period: string): Promise<GstSource>;
