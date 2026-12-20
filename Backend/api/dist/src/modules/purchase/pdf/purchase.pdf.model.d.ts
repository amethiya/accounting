import { type CompanyProfile, type PrintView, type PurchaseDocumentDetail } from '@books/shared';
import type { TFunction } from 'i18next';
import type { DocumentBrand } from '../../branding/branding.service.js';
/**
 * T-1407 D3: the print model of a purchase order or debit note. A pure function of what the service gathered
 * (document detail, company profile, print settings, logo, brand): no database, no HTTP. Values are formatted
 * here (lakh/crore grouping, DD-MM-YYYY) and labels resolved through the `documents` translator. ITC
 * eligibility is internal and never part of the model.
 */
export interface PurchasePdfModelInput {
    t: TFunction;
    detail: PurchaseDocumentDetail;
    profile: CompanyProfile;
    print: PrintView;
    logoDataUri: string | null;
    brand: DocumentBrand;
    locale: string;
}
export interface PdfParty {
    name: string;
    addressLines: string[];
    gstin: string | null;
    stateText: string | null;
    pan: string | null;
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
    first: {
        amount: string;
        rate: string;
    };
    half: {
        amount: string;
        rate: string;
    } | null;
    cess: string;
    reverseCharge: boolean;
    total: string;
}
export interface PurchasePdfModel {
    t: TFunction;
    locale: string;
    brand: DocumentBrand;
    title: string;
    watermark: string | null;
    paper: 'A4' | 'A5';
    logoDataUri: string | null;
    from: PdfParty;
    to: PdfParty;
    meta: Array<{
        label: string;
        value: string;
    }>;
    regime: 'intra' | 'inter';
    firstTaxLabel: string;
    halfTaxLabel: string;
    showCess: boolean;
    showReverseCharge: boolean;
    lines: PdfLine[];
    totals: Array<{
        label: string;
        value: string;
        strong: boolean;
        note: boolean;
    }>;
    amountInWords: string;
    notes: string | null;
    terms: string | null;
    signature: {
        forCompany: string;
        label: string;
    } | null;
    footer: string | null;
}
export declare function buildPurchasePdfModel(input: PurchasePdfModelInput): PurchasePdfModel;
