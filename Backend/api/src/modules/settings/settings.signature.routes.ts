import { signatureView } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { companyGuard as preValidation, settingsCtx } from './settings.controller.js';
import * as signature from './settings.signature.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS, type FastifyPluginAsyncZod } from '../../common/http.js';

/** One small file and its text fields, held in memory. */
async function readUpload(request: FastifyRequest, maxBytes: number): Promise<{ bytes: Buffer; fields: Record<string, string> }> {
  if (!request.isMultipart()) throw new AppError('STATEMENT_UPLOAD_MULTIPART_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  let bytes: Buffer | null = null;
  const fields: Record<string, string> = {};
  try {
    for await (const part of request.parts({ limits: { fileSize: maxBytes, files: 1 } })) {
      if (part.type === 'field') fields[part.fieldname] = String(part.value);
      else bytes = await part.toBuffer();
    }
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (code === 'FST_REQ_FILE_TOO_LARGE') throw new AppError('SETTINGS_SIGNATURE_FILE_TOO_LARGE', { maxKb: maxBytes / 1024 });
    if (code.startsWith('FST_')) throw new AppError('STATEMENT_UPLOAD_MULTIPART_MALFORMED', undefined, { fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] }, cause: error });
    throw error;
  }
  if (!bytes?.length) throw new AppError('STATEMENT_UPLOAD_FILE_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  return { bytes, fields };
}

/** T-6510: the picture and the certificate that go on printed documents, `/api/v1/settings/signature`. */
export const settingsSignatureRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['settings'];
  const response = { 200: signatureView };
  const edit = { config: { requiredPermission: 'settings.edit' }, preValidation } as const;
  const upload = { tags, consumes: ['multipart/form-data'], response };
  const answer = (run: (request: FastifyRequest) => Promise<unknown>) => async (request: FastifyRequest, reply: FastifyReply) => reply.status(HTTP_STATUS.OK).send(await run(request));

  app.get('/settings/signature', { config: { requiredPermission: 'settings.view' }, preValidation, schema: { tags, response } }, answer((r) => signature.getSignature(settingsCtx(r))));
  app.get('/settings/signature/image', { config: { requiredPermission: 'settings.view' }, preValidation, schema: { tags } }, async (request, reply) => {
    const ctx = settingsCtx(request);
    const image = await signature.readImage(ctx.client, ctx.companyId);
    if (!image) throw new AppError('SETTINGS_SIGNATURE_NOT_FOUND');
    return reply.header('Cache-Control', 'no-store').header('Content-Type', image.contentType).send(image.bytes);
  });
  app.put('/settings/signature/image', { ...edit, schema: upload }, answer(async (r) => signature.setImage(settingsCtx(r), (await readUpload(r, signature.SIGNATURE_IMAGE_MAX_BYTES)).bytes)));
  app.delete('/settings/signature/image', { ...edit, schema: { tags, response } }, answer((r) => signature.removeImage(settingsCtx(r))));
  app.put(
    '/settings/signature/certificate',
    { ...edit, schema: upload },
    answer(async (r) => {
      const { bytes, fields } = await readUpload(r, signature.CERTIFICATE_MAX_BYTES);
      return signature.setCertificate(settingsCtx(r), bytes, fields['password'] ?? '');
    }),
  );
  app.delete('/settings/signature/certificate', { ...edit, schema: { tags, response } }, answer((r) => signature.removeCertificate(settingsCtx(r))));
};
