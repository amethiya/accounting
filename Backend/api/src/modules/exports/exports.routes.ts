import { booksExportQuery } from '@books/shared';

import * as controller from './exports.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Whole-books export (T-2103, M15). The key is written literally at the call site. */
export const exportsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/exports/books',
    { config: { requiredPermission: 'exports.export' }, preValidation: controller.companyGuard, schema: { tags: ['exports'], querystring: booksExportQuery } },
    controller.books,
  );
};
