import { AppError } from '../../common/errors.js';
/** T-1901: the typed errors this module raises (reasons live in the shared catalogue). */
export const gstTaxRateNotFound = () => new AppError('GST_TAX_RATE_NOT_FOUND');
export const gstRateNotZero = (taxRateId) => new AppError('GST_RATE_NOT_ZERO', { taxRateId });
export const gstUqcUnknown = (uqc) => new AppError('GST_UQC_UNKNOWN', { uqc });
export const gstPeriodInvalid = () => new AppError('GST_PERIOD_INVALID');
export const gstCompanyNotRegistered = () => new AppError('GST_COMPANY_NOT_REGISTERED');
/** T-1905: GSTR-2B uploads. */
export const gst2bFileType = () => new AppError('GST_2B_FILE_TYPE', undefined, { fieldIssues: { file: [{ code: 'FILE_TYPE_UNSUPPORTED' }] } });
export const gst2bFileTooLarge = (maxBytes) => new AppError('GST_2B_FILE_TOO_LARGE', { maxBytes });
export const gst2bDuplicateFile = (uploadId) => new AppError('GST_2B_DUPLICATE_FILE', { uploadId });
export const gst2bUploadNotFound = () => new AppError('GST_2B_UPLOAD_NOT_FOUND');
export const gst2bUploadStateInvalid = (status) => new AppError('GST_2B_UPLOAD_STATE_INVALID', { status });
/** T-1906: GSTR-2B to books ITC match. */
export const gst2bNotUploaded = () => new AppError('GST_2B_NOT_UPLOADED');
export const gstItcRowNotFound = () => new AppError('GST_ITC_ROW_NOT_FOUND');
export const gstItcDocumentNotFound = () => new AppError('GST_ITC_DOCUMENT_NOT_FOUND');
export const gstItcDocumentTaken = (rowKey) => new AppError('GST_ITC_DOCUMENT_TAKEN', { rowKey });
export const gstItcDecisionInvalid = (reason) => new AppError('GST_ITC_DECISION_INVALID', { reason });
//# sourceMappingURL=gst.errors.js.map