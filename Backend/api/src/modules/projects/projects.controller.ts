import type { ProjectBody, ProjectEntryBody, ProjectHoursQuery, ProjectInvoiceBody, ProjectListQuery, ProjectPersonBody, ProjectPersonUpdateBody, ProjectTimeBody, ProjectTimeQuery, ProjectTimeUpdateBody, ProjectUpdateBody, RecordListQuery } from '@books/shared';

import * as service from './projects.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for job costing. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('projects');

export const list = action<unknown, ProjectListQuery>((ctx, { query }) => service.list(ctx, query));
export const get = action<Id>((ctx, { params }) => service.get(ctx, params.id));
export const create = action<unknown, unknown, ProjectBody>((ctx, { body }) => service.create(ctx, body), HTTP_STATUS.CREATED);
export const update = action<Id, unknown, ProjectUpdateBody>((ctx, { params, body }) => service.update(ctx, params.id, body));
export const listPeople = action((ctx) => service.listPeople(ctx));
export const createPerson = action<unknown, unknown, ProjectPersonBody>((ctx, { body }) => service.savePerson(ctx, null, body), HTTP_STATUS.CREATED);
export const updatePerson = action<Id, unknown, ProjectPersonUpdateBody>((ctx, { params, body }) => service.savePerson(ctx, params.id, body));
export const listTime = action<unknown, ProjectTimeQuery>((ctx, { query }) => service.listTime(ctx, query));
export const createTime = action<unknown, unknown, ProjectTimeBody>((ctx, { body }) => service.saveTime(ctx, null, body), HTTP_STATUS.CREATED);
export const updateTime = action<Id, unknown, ProjectTimeUpdateBody>((ctx, { params, body }) => service.saveTime(ctx, params.id, body));
export const removeTime = action<Id>((ctx, { params }) => service.removeTime(ctx, params.id));
export const listCandidates = action<unknown, RecordListQuery>((ctx, { query }) => service.listCandidates(ctx, query));
export const addEntry = action<Id, unknown, ProjectEntryBody>((ctx, { params, body }) => service.addEntry(ctx, params.id, body), HTTP_STATUS.CREATED);
export const removeEntry = action<Id>((ctx, { params }) => service.removeEntry(ctx, params.id));
export const invoice = action<Id, unknown, ProjectInvoiceBody>((ctx, { params, body }) => service.invoice(ctx, params.id, body), HTTP_STATUS.CREATED);
export const profitReport = action((ctx) => service.profitReport(ctx));
export const hoursReport = action<unknown, ProjectHoursQuery>((ctx, { query }) => service.hoursReport(ctx, query));
