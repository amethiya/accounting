import type { BankingDocType } from '@books/shared';
import { type ReviewAdapter } from '../review/review.service.js';
export declare function bankingReviewAdapterFor(docType: BankingDocType): ReviewAdapter;
export declare const bankingReviewAdapter: (docType: BankingDocType) => ReviewAdapter;
/** D1: `registerBankingReviewType(docType)`. */
export declare function registerBankingReviewType(docType: BankingDocType): void;
