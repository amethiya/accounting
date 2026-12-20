import { AppError } from '../../common/errors.js';
/** T-1901: the typed errors this module raises (reasons live in the shared catalogue). */
export declare const gstTaxRateNotFound: () => AppError<"GST_TAX_RATE_NOT_FOUND">;
export declare const gstRateNotZero: (taxRateId: string) => AppError<"GST_RATE_NOT_ZERO">;
export declare const gstUqcUnknown: (uqc: string) => AppError<"GST_UQC_UNKNOWN">;
export declare const gstPeriodInvalid: () => AppError<"GST_PERIOD_INVALID">;
export declare const gstCompanyNotRegistered: () => AppError<"GST_COMPANY_NOT_REGISTERED">;
/** T-1905: GSTR-2B uploads. */
export declare const gst2bFileType: () => AppError<"GST_2B_FILE_TYPE">;
export declare const gst2bFileTooLarge: (maxBytes: number) => AppError<"GST_2B_FILE_TOO_LARGE">;
export declare const gst2bDuplicateFile: (uploadId: string) => AppError<"GST_2B_DUPLICATE_FILE">;
export declare const gst2bUploadNotFound: () => AppError<"GST_2B_UPLOAD_NOT_FOUND">;
export declare const gst2bUploadStateInvalid: (status: string) => AppError<"GST_2B_UPLOAD_STATE_INVALID">;
/** T-1906: GSTR-2B to books ITC match. */
export declare const gst2bNotUploaded: () => AppError<"GST_2B_NOT_UPLOADED">;
export declare const gstItcRowNotFound: () => AppError<"GST_ITC_ROW_NOT_FOUND">;
export declare const gstItcDocumentNotFound: () => AppError<"GST_ITC_DOCUMENT_NOT_FOUND">;
export declare const gstItcDocumentTaken: (rowKey: string) => AppError<"GST_ITC_DOCUMENT_TAKEN">;
export declare const gstItcDecisionInvalid: (reason: string) => AppError<"GST_ITC_DECISION_INVALID">;
