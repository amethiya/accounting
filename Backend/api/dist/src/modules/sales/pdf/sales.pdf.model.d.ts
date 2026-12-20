import { type CompanyProfile, type PrintView, type SalesDocType, type SalesDocumentDetail } from '@books/shared';
import type { TFunction } from 'i18next';
import type { DocumentBrand } from '../../branding/branding.service.js';
/**
 * T-1307 D7: the print model of a sales document. A pure function of what the service gathered (the document
 * detail, the company profile, the print settings, the bank account, the logo, the brand): no database, no
 * HTTP. Values are already formatted (D10: lakh/crore grouping, Latin digits, DD-MM-YYYY) and labels are
 * resolved through the `documents` translator, so the template only lays them out.
 */
export type CopyKind = 'original' | 'duplicate' | 'triplicate';
export interface PdfBankDetails {
    name: string;
    bankName: string | null;
    accountNumber: string;
    ifsc: string;
    branch: string | null;
}
export interface PdfModelInput {
    t: TFunction;
    detail: SalesDocumentDetail;
    profile: CompanyProfile;
    print: PrintView;
    bank: PdfBankDetails | null;
    /** A `data:` URI of the company's logo, or null. */
    logoDataUri: string | null;
    brand: DocumentBrand;
    locale: string;
    copy: CopyKind;
}
export interface PdfParty {
    name: string;
    addressLines: string[];
    gstin: string | null;
    pan: string | null;
    stateText: string | null;
    phone: string | null;
    email: string | null;
}
export interface PdfLine {
    serial: string;
    item: string;
    description: string | null;
    hsn: string;
    quantity: string;
    unit: string;
    rate: string;
    discount: string;
    taxable: string;
    gstRate: string;
    /** CGST (or IGST) cell; for an intra-state document `half` is the SGST/UTGST cell. */
    first: {
        amount: string;
        rate: string;
    };
    half: {
        amount: string;
        rate: string;
    } | null;
    cess: string;
    total: string;
}
export interface PdfBreakupRow {
    rate: string;
    taxable: string;
    first: string;
    half: string | null;
    cess: string;
    totalTax: string;
}
export interface PdfModel {
    t: TFunction;
    locale: string;
    brand: DocumentBrand;
    docType: SalesDocType;
    title: string;
    copyLabel: string | null;
    watermark: string | null;
    paper: 'A4' | 'A5';
    logoDataUri: string | null;
    supplier: PdfParty;
    customer: PdfParty;
    shipTo: {
        name: string | null;
        addressLines: string[];
        stateText: string | null;
    } | null;
    meta: Array<{
        label: string;
        value: string;
    }>;
    regime: 'intra' | 'inter';
    firstTaxLabel: string;
    halfTaxLabel: string;
    showCess: boolean;
    lines: PdfLine[];
    totals: Array<{
        label: string;
        value: string;
        strong: boolean;
    }>;
    breakup: PdfBreakupRow[];
    amountInWords: string;
    notes: string | null;
    terms: string | null;
    bank: Array<{
        label: string;
        value: string;
    }> | null;
    signature: {
        forCompany: string;
        label: string;
    } | null;
    footer: string | null;
}
/** "Maharashtra (27)"; a code outside the list prints as the bare code. */
export declare function stateText(code: string | null | undefined): string | null;
export declare function buildPdfModel(input: PdfModelInput): PdfModel;
