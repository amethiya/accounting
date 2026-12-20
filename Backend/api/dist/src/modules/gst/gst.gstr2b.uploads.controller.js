import { GST_2B_JSON_MAX_BYTES } from '@books/shared';
import * as service from './gst.gstr2b.uploads.service.js';
import { gstCtx } from './gst.settings.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
/** `POST`: multipart, one file in field `file`, streamed straight to storage (never buffered). `gst.create`. */
export async function upload(request, reply) {
    const ctx = gstCtx(request);
    if (!request.isMultipart())
        throw fileRequired();
    let outcome = null;
    try {
        for await (const part of request.parts({ limits: { fileSize: GST_2B_JSON_MAX_BYTES + 1, fields: 3 } })) {
            if (part.type === 'field')
                continue;
            if (part.fieldname !== 'file' || outcome !== null) {
                part.file.resume();
                throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
            }
            const stream = part.file;
            try {
                outcome = await service.upload(ctx, { filename: part.filename, stream, isTruncated: () => stream.truncated === true });
            }
            finally {
                stream.resume();
            }
        }
    }
    catch (error) {
        // The service stored the file but the request then failed: the transaction rolls back, so the file goes too.
        if (outcome !== null)
            await service.abandonUpload(outcome.storageKey, (m) => request.log.warn(m));
        if (error instanceof AppError)
            throw error;
        const code = error.code;
        if (code === 'FST_REQ_FILE_TOO_LARGE')
            throw new AppError('GST_2B_FILE_TOO_LARGE', { maxBytes: GST_2B_JSON_MAX_BYTES });
        if (typeof code === 'string' && code.startsWith('FST_')) {
            throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] }, cause: error });
        }
        throw error;
    }
    if (outcome === null)
        throw fileRequired();
    await reply.status(HTTP_STATUS.ACCEPTED).send(outcome.upload);
}
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.list(gstCtx(request), request.query));
}
export async function get(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.get(gstCtx(request), request.params.id));
}
export async function listRows(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.listRows(gstCtx(request), request.params.id, request.query));
}
export async function discard(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.discard(gstCtx(request), request.params.id));
}
export async function retry(request, reply) {
    await reply.status(HTTP_STATUS.ACCEPTED).send(await service.retry(gstCtx(request), request.params.id));
}
//# sourceMappingURL=gst.gstr2b.uploads.controller.js.map