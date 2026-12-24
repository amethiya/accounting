import { domainCheckQuery, publicAssetParams, publicAssetQuery, publicBrand, publicBrandQuery } from '@books/shared';

import * as controller from './branding.public.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-2302 D8: public, unauthenticated, read-only. The per-IP limit is the same @fastify/rate-limit the auth public
 * routes use; the number is higher because every page load of either portal fetches the brand.
 */
const PUBLIC_BRAND_LIMIT = { max: 60, timeWindow: '1 minute' };
/** Every question comes from one address, our own web server. */
const DOMAIN_CHECK_LIMIT = { max: 600, timeWindow: '1 minute' };

export const brandingPublicRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['branding'];
  const config = { public: true, rateLimit: PUBLIC_BRAND_LIMIT };

  app.get(
    '/public/brand',
    { config, schema: { tags, summary: 'The brand for a host (public)', querystring: publicBrandQuery, response: { 200: publicBrand } } },
    controller.getBrand,
  );
  app.get(
    '/public/brand/domain-check',
    { config: { public: true, rateLimit: DOMAIN_CHECK_LIMIT }, schema: { tags, summary: 'Is this host one of ours? Asked by the web server before it gets a certificate (public)', querystring: domainCheckQuery } },
    controller.checkDomain,
  );
  for (const kind of ['logo', 'favicon'] as const) {
    app.get(
      `/public/brands/:id/${kind}`,
      { config, schema: { tags, summary: `A brand's uploaded ${kind} (public)`, params: publicAssetParams, querystring: publicAssetQuery } },
      controller.assetHandler(kind),
    );
  }
};
