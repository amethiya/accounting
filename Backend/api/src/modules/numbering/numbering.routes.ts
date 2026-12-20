import * as controller from './numbering.controller.js';
import { numberSeriesSettingsView, setTemplateBody, setYearSeriesBody, templateParams, yearSeriesParams } from './numbering.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Number series settings (T-0902), under `/api/v1/settings/number-series`. Every
 * `requiredPermission` is written out literally; the company guard is a
 * `preValidation` hook so a company-less caller gets 403 before a body is parsed.
 */
export const numberingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['settings'];
  const preValidation = controller.companyGuard;

  app.get(
    '/settings/number-series',
    {
      config: { requiredPermission: 'settings.view' },
      preValidation,
      schema: { tags, summary: 'Number series templates and per-financial-year series', response: { 200: numberSeriesSettingsView } },
    },
    controller.list,
  );

  app.put(
    '/settings/number-series/templates/:seriesKey',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, summary: 'Set the template applied to each new financial year', params: templateParams, body: setTemplateBody, response: { 200: numberSeriesSettingsView } },
    },
    controller.putTemplate,
  );

  app.put(
    '/settings/number-series/years/:financialYearId/:seriesKey',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, summary: 'Set prefix, padding and start number for one financial year (before the first document)', params: yearSeriesParams, body: setYearSeriesBody, response: { 200: numberSeriesSettingsView } },
    },
    controller.putYearSeries,
  );
};
