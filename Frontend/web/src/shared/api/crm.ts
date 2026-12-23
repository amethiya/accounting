import { leadBoard, leadDetail, leadFollowUpView, leadReport, leadStageView, leadView, paginated, refView } from '@books/shared';
import type { LeadActivityBody, LeadBody, LeadConvertBody, LeadReportQuery, LeadStageBody, LeadStageMoveBody, LeadStageUpdateBody, LeadUpdateBody } from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

export interface LeadListParams {
  page: number;
  pageSize: number;
  search?: string | undefined;
  status: string;
  mine?: boolean | undefined;
}
export const listLeadStages = (signal?: AbortSignal) => moduleGet('/crm/stages', z.object({ data: z.array(leadStageView) }), {}, signal);
export const createLeadStage = (body: LeadStageBody) => moduleSend('POST', '/crm/stages', leadStageView, body);
export const updateLeadStage = (id: string, body: LeadStageUpdateBody) => moduleSend('PUT', `/crm/stages/${id}`, leadStageView, body);
export const listLeadPeople = (signal?: AbortSignal) => moduleGet('/crm/people', z.object({ data: z.array(refView) }), {}, signal);
export const getLeadBoard = (signal?: AbortSignal) => moduleGet('/crm/board', leadBoard, {}, signal);
export const getLeadReport = (query: LeadReportQuery, signal?: AbortSignal) => moduleGet('/crm/report', leadReport, query, signal);
export const listFollowUps = (mine: boolean, signal?: AbortSignal) => moduleGet('/crm/follow-ups', z.object({ data: z.array(leadFollowUpView) }), { mine }, signal);
export const finishFollowUp = (id: string) => moduleSend('POST', `/crm/follow-ups/${id}/done`, leadDetail);
export const listLeads = (query: LeadListParams, signal?: AbortSignal) => moduleGet('/crm/leads', paginated(leadView), query, signal);
export const getLead = (id: string, signal?: AbortSignal) => moduleGet(`/crm/leads/${id}`, leadDetail, {}, signal);
export const createLead = (body: LeadBody) => moduleSend('POST', '/crm/leads', leadDetail, body);
export const updateLead = (id: string, body: LeadUpdateBody) => moduleSend('PUT', `/crm/leads/${id}`, leadDetail, body);
export const moveLead = (id: string, body: LeadStageMoveBody) => moduleSend('POST', `/crm/leads/${id}/stage`, leadDetail, body);
export const convertLead = (id: string, body: LeadConvertBody) => moduleSend('POST', `/crm/leads/${id}/convert`, leadDetail, body);
export const addLeadActivity = (id: string, body: LeadActivityBody) => moduleSend('POST', `/crm/leads/${id}/activities`, leadDetail, body);
