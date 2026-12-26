import { z } from 'zod';

import { entryRulesView } from './entry-rules.js';
import { printDesign } from './print-design.js';
import { effectiveReviewPolicy, reviewPolicy } from './registry.js';
import { UPI_ID_PATTERN } from '../sales/upi.js';
import { localeCode } from '../users/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** T-0901 — request and response schemas for the company settings API. */

const expectedVersion = z.number().int().min(1);
const documentTypeKey = z.string().regex(/^[a-z][a-z_]{1,40}$/, VALIDATION_CODES.FORMAT_INVALID);
const featureKey = z.string().regex(/^[a-z][a-z_]{1,40}$/, VALIDATION_CODES.FORMAT_INVALID);

// ------------------------------------------------------------------ requests

export const putGeneralBody = z.object({ expectedVersion, defaultLocale: localeCode }).strict();
export type PutGeneralBody = z.infer<typeof putGeneralBody>;

export const putDocumentDefaultsBody = z
  .object({
    expectedVersion,
    taxInclusivePricing: z.boolean(),
    roundOff: z.object({ enabled: z.boolean(), ledgerId: z.string().uuid().nullable() }).strict(),
    defaultPaymentTermsDays: z.number().int().min(0).max(365),
  })
  .strict();
export type PutDocumentDefaultsBody = z.infer<typeof putDocumentDefaultsBody>;

export const paperSize = z.enum(['a4', 'a5']);
export type PaperSize = z.infer<typeof paperSize>;

const optionalText = (max: number) =>
  z
    .string()
    .max(max, VALIDATION_CODES.TOO_LONG)
    .nullable()
    .transform((v) => (v === null || v.trim() === '' ? null : v));

export const putPrintBody = z
  .object({
    expectedVersion,
    paperSize,
    showLogo: z.boolean(),
    showBankDetails: z.boolean(),
    bankAccountId: z.string().uuid().nullable(),
    showSignature: z.boolean(),
    signatoryLabel: optionalText(60),
    terms: optionalText(2000),
    footer: optionalText(500),
    watermarkPendingReview: z.boolean(),
    /** M22: the UPI ID printed as a payment code on invoices; null prints none. Optional so an older client leaves it as it is. */
    upiId: z.string().trim().regex(UPI_ID_PATTERN, VALIDATION_CODES.FORMAT_INVALID).nullable().optional(),
    /** The invoice designer's choices. Optional so an older client leaves them as they are. */
    design: printDesign.optional(),
  })
  .strict();
export type PutPrintBody = z.infer<typeof putPrintBody>;

/** Draws a made-up invoice with these choices, before they are saved. */
export const printPreviewBody = putPrintBody.omit({ expectedVersion: true });
export type PrintPreviewBody = z.infer<typeof printPreviewBody>;
export const printPreviewResponse = z.object({ html: z.string(), paperSize });
export type PrintPreviewResponse = z.infer<typeof printPreviewResponse>;

export const putReviewPolicyBody = z
  .object({
    expectedVersion,
    policy: reviewPolicy,
    overrides: z.array(z.object({ documentType: documentTypeKey, policy: effectiveReviewPolicy }).strict()).max(50),
  })
  .strict();
export type PutReviewPolicyBody = z.infer<typeof putReviewPolicyBody>;

export const putFeaturesBody = z
  .object({
    expectedVersion,
    features: z.array(z.object({ key: featureKey, enabled: z.boolean() }).strict()).max(50),
  })
  .strict();
export type PutFeaturesBody = z.infer<typeof putFeaturesBody>;

// ----------------------------------------------------------------- responses

export const autoReason = z.enum(['non_posting', 'engaged', 'self_managed']);
export type AutoReason = z.infer<typeof autoReason>;

export const reviewSource = z.enum(['override', 'company', 'auto']);
export type ReviewSource = z.infer<typeof reviewSource>;

const idName = z.object({ id: z.string().uuid(), name: z.string() });

export const documentDefaultsView = z.object({
  taxInclusivePricing: z.boolean(),
  roundOff: z.object({ enabled: z.boolean(), ledger: idName.nullable() }),
  defaultPaymentTermsDays: z.number().int(),
});
export type DocumentDefaultsView = z.infer<typeof documentDefaultsView>;

export const featureView = z.object({ key: z.string(), enabled: z.boolean(), isDefault: z.boolean() });
export type FeatureView = z.infer<typeof featureView>;

export const printView = z.object({
  paperSize,
  showLogo: z.boolean(),
  showBankDetails: z.boolean(),
  bankAccount: idName.nullable(),
  showSignature: z.boolean(),
  signatoryLabel: z.string().nullable(),
  terms: z.string().nullable(),
  footer: z.string().nullable(),
  watermarkPendingReview: z.boolean(),
  upiId: z.string().nullable(),
  design: printDesign,
});
export type PrintView = z.infer<typeof printView>;

export const reviewResolution = z.object({
  policy: effectiveReviewPolicy,
  source: reviewSource,
  autoReason: autoReason.nullable(),
  managingFirm: idName.nullable(),
});
export type ReviewResolution = z.infer<typeof reviewResolution>;

export const settingsView = z.object({
  version: z.number().int(),
  general: z.object({ defaultLocale: localeCode }),
  documentDefaults: documentDefaultsView,
  entryRules: entryRulesView,
  print: printView,
  review: z.object({
    policy: reviewPolicy,
    overrides: z.array(z.object({ documentType: z.string(), policy: effectiveReviewPolicy })),
    effective: z.array(
      z.object({
        documentType: z.string(),
        policy: effectiveReviewPolicy,
        source: reviewSource,
        autoReason: autoReason.nullable(),
      }),
    ),
    managingFirm: idName.nullable(),
  }),
  features: z.array(featureView),
  updatedAt: z.string(),
  updatedBy: idName.nullable(),
});
export type SettingsView = z.infer<typeof settingsView>;

export const documentDefaultsResponse = z.object({
  version: z.number().int(),
  defaultLocale: localeCode,
  documentDefaults: documentDefaultsView,
  entryRules: entryRulesView,
  features: z.array(featureView),
  watermarkPendingReview: z.boolean(),
});
export type DocumentDefaultsResponse = z.infer<typeof documentDefaultsResponse>;

/** T-6510: the signature on printed documents. The certificate itself never leaves the server. */
export const signatureView = z.object({
  image: z.object({ updatedAt: z.string() }).nullable(),
  certificate: z.object({ name: z.string(), issuer: z.string().nullable(), validFrom: z.string(), validTo: z.string(), inForce: z.boolean() }).nullable(),
});
export type SignatureView = z.infer<typeof signatureView>;
