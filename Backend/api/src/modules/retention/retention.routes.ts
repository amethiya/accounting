import { retentionOverview } from '@books/shared';

import { getRetention } from './retention.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-4205 D6: read-only platform oversight of uploaded-file retention. No run-now endpoint by design. */
export const retentionRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/platform/retention',
    {
      config: { requiredPermission: 'settings.view' },
      schema: { tags: ['platform'], summary: 'Uploaded-file retention policy, pending purge counts and recent runs', response: { 200: retentionOverview } },
    },
    getRetention,
  );
};
