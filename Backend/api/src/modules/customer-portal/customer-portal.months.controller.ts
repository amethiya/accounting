import type { CompanyMonthListBody, FirmMonthList, MarkMonthBody, PracticeMonthListQuery, RemindMonthBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { companyCtx, firmCtx } from './customer-portal.controller.js';
import * as service from './customer-portal.months.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only. */
export async function months(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.months(await companyCtx(request)));
}
export async function mark(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.mark(await companyCtx(request), request.body as MarkMonthBody));
}
export async function setCompanyList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.setCompanyList(await companyCtx(request), request.body as CompanyMonthListBody));
}
export async function practiceMonths(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.practiceMonths(await firmCtx(request), request.query as PracticeMonthListQuery));
}
export async function remind(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.remind(await firmCtx(request), request.body as RemindMonthBody));
}
export async function firmList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.firmList(await firmCtx(request)));
}
export async function saveFirmList(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.saveFirmList(await firmCtx(request), request.body as FirmMonthList));
}
