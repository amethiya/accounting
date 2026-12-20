import { ERROR_CATALOG, renderEn } from './error-catalog.js';
import { fieldsFromIssues } from './validation-messages.en.js';
/**
 * The one error type every layer above the database (and any HTTP client
 * like lib/parser-client.ts) throws. Constructed from a `reason` and its
 * typed `params` only: the coarse `code`, the HTTP status and the English
 * fallback `message` all come from `ERROR_CATALOG`, so no call site writes
 * prose or picks a status. plugins/error-handler.plugin.ts turns this into the
 * { error: { code, reason, message, params, fields, fieldIssues } } envelope
 * (HANDOFF §6.5): never build that shape by hand elsewhere.
 */
export class AppError extends Error {
    reason;
    code;
    statusCode;
    params;
    fieldIssues;
    details;
    /** English fallback for `fieldIssues`; derived, never set by a caller. */
    fields;
    constructor(reason, ...args) {
        const params = args[0];
        const options = args[1];
        const entry = ERROR_CATALOG[reason];
        super(renderEn(entry.en, params, (name) => {
            console.warn(`AppError ${reason}: missing param "${name}" for the English message.`);
        }), options?.cause !== undefined ? { cause: options.cause } : undefined);
        this.name = 'AppError';
        this.reason = reason;
        this.code = options?.wraps?.code ?? entry.code;
        this.statusCode = options?.wraps?.statusCode ?? entry.status;
        // Assigned conditionally so an absent value stays genuinely absent
        // under exactOptionalPropertyTypes, instead of being set to `undefined`.
        if (params !== undefined && Object.keys(params).length > 0) {
            this.params = params;
        }
        if (options?.details !== undefined)
            this.details = options.details;
        if (options?.fieldIssues !== undefined) {
            this.fieldIssues = options.fieldIssues;
            this.fields = fieldsFromIssues(options.fieldIssues);
        }
    }
}
//# sourceMappingURL=errors.js.map