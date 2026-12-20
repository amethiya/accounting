import * as service from './branding.manage.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
function ctxOf(request) {
    if (!request.pg || !request.auth || !request.tenancy)
        throw new AppError('TENANCY_SCOPE_REQUIRED');
    const { scopeType, partnerId } = request.tenancy;
    if (scopeType !== 'platform' && scopeType !== 'partner')
        throw new AppError('TENANCY_SCOPE_FORBIDDEN');
    return {
        client: request.pg,
        actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
        scopeType,
        partnerId: scopeType === 'partner' ? partnerId : null,
    };
}
export async function list(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.list(ctxOf(request), request.query));
}
export async function get(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.get(ctxOf(request), request.params.id));
}
export async function validate(request, reply) {
    ctxOf(request);
    await reply.status(HTTP_STATUS.OK).send(service.validate(request.body.brand));
}
export async function create(request, reply) {
    await reply.status(HTTP_STATUS.CREATED).send(await service.create(ctxOf(request), request.body));
}
export async function update(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.update(ctxOf(request), request.params.id, request.body));
}
export async function assign(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.assign(ctxOf(request), request.params.id, request.body));
}
export async function archive(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.archive(ctxOf(request), request.params.id, request.body.version));
}
export async function restore(request, reply) {
    await reply.status(HTTP_STATUS.OK).send(await service.restore(ctxOf(request), request.params.id, request.body.version));
}
const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
/** Multipart, one file in field `file`; streamed straight to storage, never buffered. */
export function uploadHandler(kind) {
    return async (request, reply) => {
        const ctx = ctxOf(request);
        if (!request.isMultipart())
            throw fileRequired();
        const id = request.params.id;
        const log = (m) => request.log.warn(m);
        let result = null;
        try {
            for await (const part of request.parts()) {
                if (part.type === 'field')
                    continue;
                if (part.fieldname !== 'file' || result !== null) {
                    part.file.resume();
                    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
                }
                try {
                    result = await service.uploadAsset(ctx, id, kind, part.file, log);
                }
                finally {
                    part.file.resume();
                }
            }
            if (result === null)
                throw fileRequired();
        }
        catch (error) {
            // The upload succeeded but the request then failed: the transaction rolls back, so the stored file goes too.
            if (result !== null)
                await service.discardStoredAsset(result.storedKey, log);
            throw error;
        }
        await reply.status(HTTP_STATUS.OK).send(result.detail);
    };
}
export function removeAssetHandler(kind) {
    return async (request, reply) => {
        await reply.status(HTTP_STATUS.OK).send(await service.removeUploadedAsset(ctxOf(request), request.params.id, kind, (m) => request.log.warn(m)));
    };
}
//# sourceMappingURL=branding.controller.js.map