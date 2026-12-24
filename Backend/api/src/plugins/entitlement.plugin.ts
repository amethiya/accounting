import { planFeatureDefinition, planFeatureForModule, type PlanFeatureKey } from '@books/shared';
import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

import { assertRouteAllowed } from '../modules/subscriptions/subscriptions.entitlements.js';

/**
 * T-2202 (M26): the plan check, the second of the two gates in PRD 2.6. It runs after `rbac.plugin`: the role decides
 * what the user may touch, the plan decides what the company has.
 *
 * A route's feature comes from its permission module (`sales.create` belongs to `feature.sales`, see PLAN_FEATURES), so
 * a new route is covered without doing anything. `config.requiredFeature` names a feature explicitly and wins.
 * Unlike permissions this is not fail-closed: a route with no plan feature (sign-in, settings, reports) is in every plan.
 *
 * Reading: a plan without a feature blocks changes, but old records stay readable and exportable, except where the
 * figures themselves are the product (`blocksReading`). A read-only subscription blocks changes to the books only.
 */
const READING_ACTIONS: ReadonlySet<string> = new Set(['view', 'export', 'print']);
const READING_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Paying, users, roles, settings, the company profile and sending papers to the accountant keep working on a stopped plan. */
export const STOPS_WHEN_READ_ONLY: ReadonlySet<string> = new Set([
  'masters', 'sales', 'purchase', 'banking', 'statement', 'accounting', 'inventory', 'expenses', 'gst', 'tds', 'einvoice', 'ewaybill', 'imports', 'branding',
  'fixedassets', 'loans', 'crm', 'payroll', 'projects', 'procurement', 'manufacturing', 'pos', 'multicurrency', 'budgets',
]);

declare module 'fastify' {
  interface FastifyContextConfig {
    /** The plan feature this route needs, when its permission module does not already say so. `null` = part of every plan. */
    requiredFeature?: PlanFeatureKey | null;
  }
}

export const entitlementPlugin: FastifyPluginAsync = fp(async (app) => {
  app.addHook('onRequest', async (request) => {
    const config = request.routeOptions.config;
    if (config.public === true || config.scopeIndependent === true || !request.pg || !request.tenancy) return;
    const [module = '', action = ''] = (config.requiredPermission ?? '').split('.');
    const { requiredFeature } = config;
    const feature = requiredFeature === undefined ? planFeatureForModule(module) : requiredFeature && planFeatureDefinition(requiredFeature);
    await assertRouteAllowed(request.pg, request.tenancy, {
      feature: feature ? { key: feature.key, blocksReading: feature.blocksReading } : null,
      writes: !READING_METHODS.has(request.method) && !READING_ACTIONS.has(action),
      stopsWhenReadOnly: STOPS_WHEN_READ_ONLY.has(module),
    });
  });
});
