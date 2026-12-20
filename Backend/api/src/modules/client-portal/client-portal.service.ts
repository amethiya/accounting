import {
  CLIENT_HOME_ACTIVITY_DAYS,
  CLIENT_HOME_ACTIVITY_MAX,
  type ClientActivityItem,
  type ClientHomeView,
} from '@books/shared';

import * as clientRequests from '../client-requests/client-requests.service.js';
import type { ClientRequestCtx } from '../client-requests/client-requests.types.js';
import * as reviewRead from '../review/review.read.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1804 - the client home summary. A read-only composition over the public service interfaces of review,
 * client-requests, settings and tenancy; it owns no table. Each section is computed only when the caller holds its
 * keys (fail closed, `null` otherwise); activity items are filtered per item by the owning service (D1, D4).
 */

export async function home(ctx: ClientRequestCtx): Promise<ClientHomeView> {
  // D2: platform and partner admissions are neither side (CLIENT_REQUEST_SIDE_INVALID).
  const side = clientRequests.sideOf(ctx);

  const company = await tenancyService.describeScope(ctx.client, { scopeType: 'company', scopeId: ctx.companyId });
  const policy = await settingsService.resolveCompanyDefaultReviewPolicy(ctx.client, ctx.companyId);

  // Sequential on purpose: one PoolClient runs one query at a time.
  const submissions = reviewRead.canSubmitAny(ctx) ? await reviewRead.submissionsSummary(ctx) : null;
  const requests = ctx.permissions.has('tasks.view') ? await clientRequests.homeSection(ctx) : null;

  const reviewEvents = await reviewRead.recentSharedEvents(ctx, side, CLIENT_HOME_ACTIVITY_DAYS, CLIENT_HOME_ACTIVITY_MAX);
  const requestEvents = await clientRequests.homeActivity(ctx, CLIENT_HOME_ACTIVITY_DAYS, CLIENT_HOME_ACTIVITY_MAX);
  const activity: ClientActivityItem[] = [
    ...reviewEvents.map((e) => ({
      at: e.at,
      source: 'review' as const,
      event: e.event,
      actor: e.actor,
      target: { kind: 'document' as const, id: e.documentId, documentType: e.documentType, label: e.label },
    })),
    ...requestEvents,
  ]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, CLIENT_HOME_ACTIVITY_MAX);

  return {
    context: {
      companyName: company?.name ?? '',
      viewerSide: side,
      managingFirm: policy.managingFirm,
      reviewPolicy: policy.policy,
    },
    submissions,
    requests,
    activity,
  };
}
