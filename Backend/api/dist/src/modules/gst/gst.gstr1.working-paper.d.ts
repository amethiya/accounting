import { type GstSettingsView, type ReadinessCheck, type ReadinessCode } from '@books/shared';
import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { TemplateSheet } from '../../lib/excel.js';
export declare const CHECK_TITLE: Record<ReadinessCode, string>;
export interface WorkingPaperInput {
    working: Gstr1Working;
    checks: ReadinessCheck[];
    company: {
        name: string;
        gstin: string;
    };
    brandName: string;
    generatedAtIst: string;
    settings: Pick<GstSettingsView, 'returnFrequency' | 'itcBasis' | 'aatoBand'>;
    rules: {
        b2clThreshold: string;
        creditNoteDeadline: string;
        hsnMinDigits: number;
        schemaVersion: string;
    };
}
export declare function buildWorkingPaperSheets(input: WorkingPaperInput): TemplateSheet[];
