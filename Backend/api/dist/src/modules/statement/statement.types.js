/** `entityType` on every audit row this module writes. */
export const STATEMENT_UPLOAD_ENTITY = 'statement_upload';
/** The worker cannot see the upload yet (the request transaction commits after the response, open question #31). Retryable. */
export class UploadNotVisibleError extends Error {
    constructor(uploadId) {
        super(`Statement upload ${uploadId} is not visible yet.`);
        this.name = 'UploadNotVisibleError';
    }
}
/** xlsx and xls share one remembered mapping ("spreadsheet"); csv has its own; a PDF has none (M2-D18). */
export function sourceKindFor(fileType) {
    if (fileType === 'xlsx' || fileType === 'xls')
        return 'spreadsheet';
    if (fileType === 'csv')
        return 'csv';
    return null;
}
//# sourceMappingURL=statement.types.js.map