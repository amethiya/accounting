import { type ExpenseReceiptFailure, type ExtractReceiptResponse } from '@books/shared';
import { type Job } from 'bullmq';
import type { Pool } from 'pg';
import { type ExtractReceiptJobData } from '../../jobs/queues.js';
import { ParserRejectedError } from '../../lib/parser-client.js';
/** D3 mapping from the parser's typed refusal to the stored failure code. */
export declare function failureCodeFor(error: ParserRejectedError): ExpenseReceiptFailure;
/** The parser's camelCase-less response as the stored view (`vendor` becomes `vendorName`), validated with Zod. */
export declare function toExtractionView(response: ExtractReceiptResponse): {
    date: string | null;
    total: string | null;
    warnings: string[];
    confidence: number;
    pageCount: number;
    taxAmount: string | null;
    taxRate: string | null;
    invoiceNumber: string | null;
    gstins: {
        value: string;
        checksumValid: boolean;
    }[];
    subtotal: string | null;
    cgst: string | null;
    sgst: string | null;
    igst: string | null;
    cess: string | null;
    fieldConfidence: {
        date: number | null;
        total: number | null;
        vendor: number | null;
        taxAmount: number | null;
        invoiceNumber: number | null;
        subtotal: number | null;
    };
    ocrUsed: boolean;
    vendorName: string | null;
};
export declare function processReceipt(job: Job<ExtractReceiptJobData>): Promise<void>;
/**
 * D4: at worker start-up, queue every live receipt that is `queued`, or `processing` for more than 10 minutes.
 * A platform-scope read of ids only; each job then runs company-scoped. Covers a laptop that was off or Redis
 * that was down at upload time. The job id makes a repeat enqueue of the same round a no-op.
 */
export declare function sweepPending(db?: Pool): Promise<number>;
