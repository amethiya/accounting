import { paginated, projectCandidateView, projectDetail, projectHoursRow, projectPersonView, projectProfitRow, projectTimeView, projectView, recordIdParams } from '@books/shared';
import type { ProjectBody, ProjectEntryBody, ProjectHoursQuery, ProjectInvoiceBody, ProjectPersonBody, ProjectPersonUpdateBody, ProjectTimeBody, ProjectTimeUpdateBody, ProjectUpdateBody } from '@books/shared';
import { z } from 'zod';

import { moduleGet, moduleSend } from './module-client.js';

interface Paged {
  page: number;
  pageSize: number;
  search?: string | undefined;
}
export const listProjects = (query: Paged & { status: string }, signal?: AbortSignal) => moduleGet('/projects', paginated(projectView), query, signal);
export const getProject = (id: string, signal?: AbortSignal) => moduleGet(`/projects/${id}`, projectDetail, {}, signal);
export const createProject = (body: ProjectBody) => moduleSend('POST', '/projects', projectDetail, body);
export const updateProject = (id: string, body: ProjectUpdateBody) => moduleSend('PUT', `/projects/${id}`, projectDetail, body);
export const invoiceProject = (id: string, body: ProjectInvoiceBody) => moduleSend('POST', `/projects/${id}/invoice`, z.object({ invoiceId: z.string() }), body);
export const listProjectCandidates = (query: Paged, signal?: AbortSignal) => moduleGet('/projects/entries', paginated(projectCandidateView), query, signal);
export const addProjectEntry = (id: string, body: ProjectEntryBody) => moduleSend('POST', `/projects/${id}/entries`, projectDetail, body);
export const removeProjectEntry = (entryId: string) => moduleSend('POST', `/projects/entries/${entryId}/remove`, projectDetail);
export const listProjectPeople = (signal?: AbortSignal) => moduleGet('/projects/people', z.object({ data: z.array(projectPersonView) }), {}, signal);
export const createProjectPerson = (body: ProjectPersonBody) => moduleSend('POST', '/projects/people', projectPersonView, body);
export const updateProjectPerson = (id: string, body: ProjectPersonUpdateBody) => moduleSend('PUT', `/projects/people/${id}`, projectPersonView, body);
export const listProjectTime = (query: { page: number; pageSize: number; projectId?: string | undefined; personId?: string | undefined; show: string }, signal?: AbortSignal) =>
  moduleGet('/projects/time', paginated(projectTimeView), query, signal);
export const createProjectTime = (body: ProjectTimeBody) => moduleSend('POST', '/projects/time', projectTimeView, body);
export const updateProjectTime = (id: string, body: ProjectTimeUpdateBody) => moduleSend('PUT', `/projects/time/${id}`, projectTimeView, body);
export const removeProjectTime = (id: string) => moduleSend('POST', `/projects/time/${id}/remove`, recordIdParams);
export const getProjectProfit = (signal?: AbortSignal) => moduleGet('/projects/profit', z.object({ data: z.array(projectProfitRow) }), {}, signal);
export const getProjectHours = (query: ProjectHoursQuery, signal?: AbortSignal) => moduleGet('/projects/hours', z.object({ data: z.array(projectHoursRow) }), query, signal);
