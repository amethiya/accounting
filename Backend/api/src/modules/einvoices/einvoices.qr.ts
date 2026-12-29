import { z } from 'zod';

import type { ReportableDocument } from '../sales/sales.reportable.service.js';

/**
 * What the government signed into the QR code: a token whose middle part holds the invoice's main facts. The signature
 * is not checked here; the facts are, so that a code never lands on the wrong document.
 */
const facts = z.object({ SellerGstin: z.string(), DocNo: z.string(), DocTyp: z.string(), DocDt: z.string(), Irn: z.string() });
export type QrFacts = z.infer<typeof facts>;

export function readQr(signed: string): QrFacts | null {
  try {
    const token = z.object({ data: z.string() }).parse(JSON.parse(Buffer.from(signed.split('.')[1] ?? '', 'base64url').toString('utf8')));
    return facts.parse(JSON.parse(token.data));
  } catch {
    return null;
  }
}

export function qrBelongsTo(qr: QrFacts, about: { gstin: string; irn: string; document: Pick<ReportableDocument, 'number' | 'docType' | 'date'> }): boolean {
  const { document: d } = about;
  return (
    qr.SellerGstin.toUpperCase() === about.gstin &&
    qr.DocNo.toUpperCase() === (d.number ?? '').toUpperCase() &&
    qr.DocTyp === (d.docType === 'credit_note' ? 'CRN' : 'INV') &&
    qr.DocDt === d.date.split('-').reverse().join('/') &&
    qr.Irn.toLowerCase() === about.irn
  );
}
