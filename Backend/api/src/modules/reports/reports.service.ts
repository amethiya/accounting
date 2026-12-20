import { REPORT_GROUP_OF, REPORT_GROUPS, isReportKey, type ReportCatalogItem, type ReportCatalogResponse, type ReportKey } from '@books/shared';

import { canAccess, missingKey } from './reports.access.js';
import { ensureDefinitionsLoaded } from './reports.definitions.js';
import { assertKnownKey, notAvailable } from './reports.errors.js';
import { getReport, listReports } from './reports.registry.js';
import * as repository from './reports.repository.js';
import type { ReportCaller, ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';

/**
 * Catalogue and favourites (T-1701). The reports module owns no accounting data: running a report calls the
 * owning module's service through the registry. Layering: routes -> controller -> this -> repository.
 */

/** D5: registered definitions the caller can VIEW, grouped, in catalogue order. */
export async function catalog(ctx: ReportCtx, caller: ReportCaller): Promise<ReportCatalogResponse> {
  ensureDefinitionsLoaded();
  const favourites = new Set(await repository.listFavourites(ctx.client, ctx.companyId, caller.userId));
  const items: ReportCatalogItem[] = [];
  for (const def of listReports()) {
    if (!canAccess(caller, def.key, 'view')) continue;
    items.push({
      key: def.key,
      group: REPORT_GROUP_OF[def.key],
      canExport: canAccess(caller, def.key, 'export'),
      canPrint: canAccess(caller, def.key, 'print'),
      favourite: favourites.has(def.key),
    });
  }
  const groups = REPORT_GROUPS.flatMap((group) => {
    const inGroup = items.filter((i) => i.group === group);
    return inGroup.length > 0 ? [{ group, items: inGroup }] : [];
  });
  // D6: a favourite of a report the user can no longer view is hidden, not deleted.
  return { groups, favourites: items.filter((i) => i.favourite).map((i) => i.key) };
}

/** D6: favouriting needs view access to that report; idempotent. */
export async function addFavourite(ctx: ReportCtx, caller: ReportCaller, key: string): Promise<void> {
  ensureDefinitionsLoaded();
  assertKnownKey(key);
  if (!getReport(key)) throw notAvailable(key);
  const missing = missingKey(caller, key, 'view');
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });
  await repository.addFavourite(ctx.client, ctx.companyId, caller.userId, key);
}

/** Idempotent, also for a key that is not favourited. No view check: removing never reveals anything. */
export async function removeFavourite(ctx: ReportCtx, caller: ReportCaller, key: string): Promise<void> {
  if (!isReportKey(key)) throw new AppError('REPORTS_UNKNOWN', { key });
  await repository.removeFavourite(ctx.client, ctx.companyId, caller.userId, key satisfies ReportKey);
}

/**
 * A report's JSON for the web (T-1703 onward). Access is the one table in `reports.access.ts`; the typed data is
 * whatever the owning module's service returns, so the JSON and the export cannot drift.
 */
export async function runReport(ctx: ReportCtx, caller: ReportCaller, key: ReportKey, params: unknown): Promise<unknown> {
  ensureDefinitionsLoaded();
  const def = getReport(key);
  if (!def) throw notAvailable(key);
  // `due_date` reports add the side's source key (T-1710 D9), so the side is passed to the access check.
  const side = (params as { side?: unknown } | null)?.side;
  const missing = missingKey(caller, key, 'view', typeof side === 'string' ? { side } : undefined);
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });
  // `params` already went through the route's Zod schema (the same schema as `def.params`); parsing twice would re-run its transforms.
  return def.run(ctx, params, caller);
}
