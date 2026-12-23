import {
  onboardPartnerBody,
  onboardPartnerResult,
  partnerDetail,
  partnerDetailParams,
  partnerSlugCheck,
  partnerSlugCheckQuery,
  partnerSummaryList,
  partnerSummaryQuery,
} from '@books/shared';

import * as controller from './partners.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * M44: partner firms in the admin portal. The permission key is necessary, never sufficient: the service limits a partner
 * to itself, and onboarding also needs every permission the new owner receives. Renaming and suspending stay on
 * `PATCH /partners/:id`; a partner's people are under `/partners/:partnerId/members` and `/invitations` (users module).
 */
export const partnersRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['partners'];
  app.get(
    '/admin/partners',
    { config: { requiredPermission: 'company.view' }, schema: { tags, summary: 'Partners with their brand, address and client counts', querystring: partnerSummaryQuery, response: { 200: partnerSummaryList } } },
    controller.list,
  );
  app.get(
    '/admin/partners/slug-check',
    { config: { requiredPermission: 'company.create' }, schema: { tags, summary: 'Is this web address free?', querystring: partnerSlugCheckQuery, response: { 200: partnerSlugCheck } } },
    controller.checkSlug,
  );
  app.post(
    '/admin/partners/onboard',
    { config: { requiredPermission: 'company.create' }, schema: { tags, summary: 'Create a partner, its CA firm and brand, and invite the owner', body: onboardPartnerBody, response: { 201: onboardPartnerResult } } },
    controller.onboard,
  );
  app.get(
    '/admin/partners/:partnerId',
    { config: { requiredPermission: 'company.view' }, schema: { tags, summary: 'One partner: firms, counts and set-up progress', params: partnerDetailParams, response: { 200: partnerDetail } } },
    controller.get,
  );
};
