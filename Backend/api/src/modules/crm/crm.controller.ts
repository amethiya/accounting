import type { LeadActivityBody, LeadBody, LeadConvertBody, LeadListQuery, LeadReportQuery, LeadStageBody, LeadStageMoveBody, LeadStageUpdateBody, LeadUpdateBody } from '@books/shared';

import * as service from './crm.service.js';
import { HTTP_STATUS } from '../../common/http.js';
import { action, featureGuard } from '../../common/module-kit.js';

/** HTTP translation for leads. No business rule lives here. */
interface Id {
  id: string;
}
export const guard = featureGuard('crm');

export const stages = action((ctx) => service.listStages(ctx));
export const createStage = action<unknown, unknown, LeadStageBody>((ctx, { body }) => service.createStage(ctx, body), HTTP_STATUS.CREATED);
export const updateStage = action<Id, unknown, LeadStageUpdateBody>((ctx, { params, body }) => service.updateStage(ctx, params.id, body));
export const people = action((ctx) => service.people(ctx));
export const board = action((ctx) => service.board(ctx));
export const list = action<unknown, LeadListQuery>((ctx, { query }) => service.list(ctx, query));
export const get = action<Id>((ctx, { params }) => service.get(ctx, params.id));
export const create = action<unknown, unknown, LeadBody>((ctx, { body }) => service.create(ctx, body), HTTP_STATUS.CREATED);
export const update = action<Id, unknown, LeadUpdateBody>((ctx, { params, body }) => service.update(ctx, params.id, body));
export const moveStage = action<Id, unknown, LeadStageMoveBody>((ctx, { params, body }) => service.moveStage(ctx, params.id, body));
export const convert = action<Id, unknown, LeadConvertBody>((ctx, { params, body }) => service.convert(ctx, params.id, body));
export const addActivity = action<Id, unknown, LeadActivityBody>((ctx, { params, body }) => service.addActivity(ctx, params.id, body), HTTP_STATUS.CREATED);
export const finishActivity = action<Id>((ctx, { params }) => service.finishActivity(ctx, params.id));
export const followUps = action<unknown, { mine?: boolean }>((ctx, { query }) => service.followUps(ctx, query.mine === true));
export const report = action<unknown, LeadReportQuery>((ctx, { query }) => service.report(ctx, query));
