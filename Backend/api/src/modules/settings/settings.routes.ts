import * as controller from './settings.controller.js';
import {
  documentDefaultsResponse,
  putDocumentDefaultsBody,
  putEntryRulesBody,
  putFeaturesBody,
  putGeneralBody,
  putPrintBody,
  putReviewPolicyBody,
  settingsView,
} from './settings.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The company settings API (T-0901), all under `/api/v1/settings`. Every
 * `requiredPermission` is written out literally at the call site (T-0207
 * enumeration). All resolve against the admitting assignment's set for the
 * `X-Company-Id` company. The company guard is a `preValidation` hook so a
 * company-less caller gets 403 before any body is parsed; RLS sits underneath.
 * `GET /settings/document-defaults` is `company.view` on purpose (D11): a
 * document-entry user fills forms without holding `settings.view`.
 */
export const settingsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['settings'];
  const preValidation = controller.companyGuard;

  app.get(
    '/settings',
    { config: { requiredPermission: 'settings.view' }, preValidation, schema: { tags, response: { 200: settingsView } } },
    controller.getSettings,
  );

  app.get(
    '/settings/document-defaults',
    { config: { requiredPermission: 'company.view' }, preValidation, schema: { tags, response: { 200: documentDefaultsResponse } } },
    controller.getDocumentDefaults,
  );

  app.put(
    '/settings/general',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putGeneralBody, response: { 200: settingsView } } },
    controller.putGeneral,
  );

  app.put(
    '/settings/document-defaults',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putDocumentDefaultsBody, response: { 200: settingsView } } },
    controller.putDocumentDefaults,
  );

  app.put(
    '/settings/entry-rules',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putEntryRulesBody, response: { 200: settingsView } } },
    controller.putEntryRules,
  );

  app.put(
    '/settings/print',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putPrintBody, response: { 200: settingsView } } },
    controller.putPrint,
  );

  app.put(
    '/settings/review-policy',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putReviewPolicyBody, response: { 200: settingsView } } },
    controller.putReviewPolicy,
  );

  app.put(
    '/settings/features',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: putFeaturesBody, response: { 200: settingsView } } },
    controller.putFeatures,
  );
};
