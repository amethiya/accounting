/**
 * The settings request and response schemas live in `@books/shared/settings`
 * (the web imports the same ones); this file only re-exports them for the
 * routes and controller.
 */
export {
  documentDefaultsResponse,
  putDocumentDefaultsBody,
  putFeaturesBody,
  putGeneralBody,
  putPrintBody,
  putReviewPolicyBody,
  settingsView,
} from '@books/shared';
export type {
  PutDocumentDefaultsBody,
  PutFeaturesBody,
  PutGeneralBody,
  PutPrintBody,
  PutReviewPolicyBody,
} from '@books/shared';
