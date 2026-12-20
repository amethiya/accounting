import { type GstDriftDoc, type GstDriftFacts, type GstDriftView, type GstReturnType } from '@books/shared';
import type { GstCtx } from './gst.types.js';
/**
 * T-1908 D2/D5 (Q-GST-17 A) - what a prepared or filed return contained, and the comparison with the books today.
 * The snapshot is the working view plus one fingerprinted entry per document used. Nothing here writes; the service
 * stores it. Money is decimal strings throughout.
 */
export declare const SNAPSHOT_MAX_BYTES: number;
export interface SnapshotDoc {
    type: GstDriftDoc['type'];
    id: string;
    number: string | null;
    date: string;
    /** SHA-256 of the date, counterparty GSTIN, place of supply and per-head totals (not the id). */
    fingerprint: string;
    facts: GstDriftFacts;
}
export interface Totals {
    taxable: string;
    igst: string;
    cgst: string;
    sgst: string;
    cess: string;
}
export interface SnapshotBody {
    returnType: GstReturnType;
    period: string;
    takenAt: string;
    /** The figures drift is measured against: GSTR-1 net outward tax; GSTR-3B Table 3.1(a) outward taxable supplies. */
    totals: Totals;
    documents: SnapshotDoc[];
    summary?: unknown;
    view?: unknown;
    itcRowKeys?: string[];
}
export declare function fingerprintOf(f: GstDriftFacts): string;
/** Builds the snapshot of the return as the books stand now. Throws the working's own errors (not registered, bad period). */
export declare function buildSnapshot(ctx: GstCtx, returnType: GstReturnType, period: string): Promise<SnapshotBody>;
/** Hash of the content that matters (not the time it was taken, not the working's generated-at stamp). */
export declare function snapshotHash(s: SnapshotBody): string;
/** D2: a snapshot over 5 MB is refused (and `architect` told). */
export declare function assertSnapshotSize(s: SnapshotBody): void;
/** D5: the documents and totals that differ between what was stored and what the books say now. */
export declare function diffSnapshots(stored: Pick<SnapshotBody, 'returnType' | 'period' | 'takenAt' | 'totals' | 'documents'>, current: Pick<SnapshotBody, 'totals' | 'documents'>, status: GstDriftView['status']): GstDriftView;
export declare const driftCountOf: (v: Pick<GstDriftView, "added" | "removed" | "changed">) => number;
