import {
  createTaskBody,
  createTaskRuleBody,
  taskClientsQuery,
  taskClientsResponse,
  taskIdParams,
  taskListQuery,
  taskListResponse,
  taskPeopleQuery,
  taskPeopleResponse,
  taskRuleListResponse,
  taskRuleSavedResponse,
  taskSummaryView,
  taskView,
  updateTaskBody,
  updateTaskRuleBody,
} from '@books/shared';
import { z } from 'zod';

import * as c from './tasks.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Firm tasks (M19), under `/api/v1/practice/tasks`, `X-Scope: ca_firm:<id>` required. The route key is necessary, never
 * sufficient: the service adds the staff rule and who may change what, and RLS sits underneath. The firm guard is a
 * `preValidation` hook so any other scope gets a typed 403 before anything is parsed.
 */
export const tasksRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['practice'];
  const preValidation = c.firmGuard;
  const params = taskIdParams;
  const view = { requiredPermission: 'tasks.view' as const };
  const create = { requiredPermission: 'tasks.create' as const };
  const edit = { requiredPermission: 'tasks.edit' as const };
  const del = { requiredPermission: 'tasks.delete' as const };
  const approve = { requiredPermission: 'tasks.approve' as const };
  const noContent = { 204: z.void() };

  app.get('/practice/tasks', { config: view, preValidation, schema: { tags, summary: "The firm's tasks across clients", querystring: taskListQuery, response: { 200: taskListResponse } } }, c.list);
  app.post('/practice/tasks', { config: create, preValidation, schema: { tags, body: createTaskBody, response: { 201: taskView } } }, c.create);
  // Static segments before `:id`.
  app.get('/practice/tasks/summary', { config: view, preValidation, schema: { tags, summary: 'Counts and what the caller may do', response: { 200: taskSummaryView } } }, c.summary);
  app.get('/practice/tasks/people', { config: view, preValidation, schema: { tags, summary: 'Who a task can be given to', querystring: taskPeopleQuery, response: { 200: taskPeopleResponse } } }, c.people);
  app.get('/practice/tasks/clients', { config: view, preValidation, schema: { tags, summary: 'Every client with its deadlines', querystring: taskClientsQuery, response: { 200: taskClientsResponse } } }, c.clients);
  app.get('/practice/tasks/rules', { config: approve, preValidation, schema: { tags, summary: 'Repeating work', response: { 200: taskRuleListResponse } } }, c.listRules);
  app.post('/practice/tasks/rules', { config: approve, preValidation, schema: { tags, body: createTaskRuleBody, response: { 201: taskRuleSavedResponse } } }, c.createRule);
  app.put('/practice/tasks/rules/:id', { config: approve, preValidation, schema: { tags, params, body: updateTaskRuleBody, response: { 200: taskRuleSavedResponse } } }, c.updateRule);
  app.delete('/practice/tasks/rules/:id', { config: approve, preValidation, schema: { tags, params, response: noContent } }, c.removeRule);
  app.get('/practice/tasks/:id', { config: view, preValidation, schema: { tags, params, response: { 200: taskView } } }, c.get);
  app.put('/practice/tasks/:id', { config: edit, preValidation, schema: { tags, params, body: updateTaskBody, response: { 200: taskView } } }, c.update);
  app.delete('/practice/tasks/:id', { config: del, preValidation, schema: { tags, params, response: noContent } }, c.remove);
};
