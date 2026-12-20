import { ERROR_CODES, toFieldIssue } from '@books/shared';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { ERROR_CATALOG } from '../common/error-catalog.js';
import { AppError } from '../common/errors.js';
import { fieldsFromIssues } from '../common/validation-messages.en.js';
/**
 * The single { error: { code, reason, message, params, fields, fieldIssues } }
 * envelope every endpoint returns (HANDOFF §6.5, T-0502). `code` is the coarse
 * class, `reason` the fine-grained code the UI translates; `message` and
 * `fields` are English developer fallbacks. Handles four cases:
 *  1. AppError: our own, deliberate; code, status and wording come from the catalogue.
 *  2. Zod schema validation failures: the request didn't match its schema.
 *  3. A malformed request body (invalid JSON).
 *  4. Anything else: an unhandled bug. Logged in full, never leaked to the client.
 */
/** Some thrown values carry a usable HTTP status; anything else is a 500. */
function readStatusCode(error) {
    const candidate = error.statusCode;
    return typeof candidate === 'number' && candidate >= 400 && candidate < 600 ? candidate : 500;
}
function isBodyParseError(error) {
    const code = error.code;
    return typeof code === 'string' && code.startsWith('FST_ERR_CTP_') && readStatusCode(error) === 400;
}
export function envelopeFor(error) {
    return {
        error: {
            code: error.code,
            reason: error.reason,
            message: error.message,
            ...(error.params ? { params: error.params } : {}),
            ...(error.fields ? { fields: error.fields } : {}),
            ...(error.fieldIssues ? { fieldIssues: error.fieldIssues } : {}),
            ...(error.details ? { details: error.details } : {}),
        },
    };
}
export const errorHandlerPlugin = fp(async (app) => {
    app.setErrorHandler((error, request, reply) => {
        if (error instanceof AppError) {
            request.log.warn({ err: error, reason: error.reason, params: error.params }, 'Request failed with a known application error');
            return reply.status(error.statusCode).send(envelopeFor(error));
        }
        if (hasZodFastifySchemaValidationErrors(error)) {
            const fieldIssues = {};
            for (const issue of error.validation) {
                const path = issue.instancePath.replace(/^\//, '').replace(/\//g, '.') || 'body';
                fieldIssues[path] = [...(fieldIssues[path] ?? []), toFieldIssue(issue.params.issue)];
            }
            request.log.warn({ err: error }, 'Request failed schema validation');
            return reply.status(400).send({
                error: {
                    code: ERROR_CODES.VALIDATION_FAILED,
                    reason: 'REQUEST_VALIDATION_FAILED',
                    message: ERROR_CATALOG.REQUEST_VALIDATION_FAILED.en,
                    fields: fieldsFromIssues(fieldIssues),
                    fieldIssues,
                },
            });
        }
        // @fastify/rate-limit throws a bare error with statusCode 429 and has already set `Retry-After` on the reply.
        if (readStatusCode(error) === 429) {
            const header = Number(reply.getHeader('retry-after'));
            const retryAfterSeconds = Number.isFinite(header) && header > 0 ? Math.ceil(header) : 60;
            request.log.warn({ err: error, retryAfterSeconds }, 'Request rate limited');
            const limited = new AppError('REQUEST_RATE_LIMITED', { retryAfterSeconds });
            return reply.status(limited.statusCode).header('retry-after', String(retryAfterSeconds)).send(envelopeFor(limited));
        }
        if (isBodyParseError(error)) {
            request.log.warn({ err: error }, 'Request body could not be parsed');
            return reply.status(400).send({
                error: {
                    code: ERROR_CODES.VALIDATION_FAILED,
                    reason: 'REQUEST_BODY_INVALID_JSON',
                    message: ERROR_CATALOG.REQUEST_BODY_INVALID_JSON.en,
                },
            });
        }
        const internal = {
            error: {
                code: ERROR_CODES.INTERNAL,
                reason: 'INTERNAL_UNEXPECTED',
                message: ERROR_CATALOG.INTERNAL_UNEXPECTED.en,
            },
        };
        if (isResponseSerializationError(error)) {
            // Our own response didn't match its schema: a bug on our side. Never
            // leak the schema/response details of that bug to the client.
            request.log.error({ err: error }, 'Response failed schema validation');
            return reply.status(500).send(internal);
        }
        request.log.error({ err: error }, 'Unhandled error');
        return reply.status(readStatusCode(error)).send(internal);
    });
});
//# sourceMappingURL=error-handler.plugin.js.map