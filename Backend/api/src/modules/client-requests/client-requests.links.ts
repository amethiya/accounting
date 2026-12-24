import { REVIEW_DOCUMENT_TYPES, findReviewDocumentType, type ClientRequestLink, type ClientRequestLinkSummary } from '@books/shared';

import type { ClientRequestCtx } from './client-requests.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { getReviewAdapter } from '../review/review.registry.js';

/**
 * T-1801 D5/D6 - the optional linked item of a `query` or `question`: a review document type or a voucher.
 * Validation goes through the review adapter (`load`, no lock) or the accounting module's public voucher read; a
 * label snapshot is stored so lists never join other modules. Visibility is fail-closed: a request linked to an
 * item is visible only to a caller who holds the item's module `.view`.
 */

export const VOUCHER_LINK_TYPE = 'voucher';
const VOUCHER_MODULE = 'accounting';

/** The permission module whose `.view` gates a link type, or null for a type this module does not know. */
export function linkModuleOf(type: string): string | null {
  if (type === VOUCHER_LINK_TYPE) return VOUCHER_MODULE;
  const def = findReviewDocumentType(type);
  return def && def.reviewable && def.available ? def.module : null;
}

/** Every link type the caller may see (they hold its module `.view`); used by the list filter and `canSee`. */
export function visibleLinkTypes(ctx: Pick<ClientRequestCtx, 'permissions'>): string[] {
  const out: string[] = [];
  for (const t of [...REVIEW_DOCUMENT_TYPES.map((d) => d.key as string), VOUCHER_LINK_TYPE]) {
    const module = linkModuleOf(t);
    if (module && ctx.permissions.has(`${module}.view` as never)) out.push(t);
  }
  return out;
}

/** D6: an unlinked request needs only `tasks.view`; a linked one also needs the item's module `.view`. */
export function canSeeLink(ctx: Pick<ClientRequestCtx, 'permissions'>, linkType: string | null): boolean {
  if (linkType === null) return true;
  const module = linkModuleOf(linkType);
  return module !== null && ctx.permissions.has(`${module}.view` as never);
}

const invalid = (reason: 'not_found' | 'type_unknown' | 'not_allowed_for_kind'): AppError => new AppError('CLIENT_REQUEST_LINK_INVALID', { reason });

/**
 * Resolves and validates a link for a new request. `type_unknown` for a type that is not a reviewable document type
 * or `voucher`; `not_found` when the item does not exist for this company or the caller cannot view its module
 * (the same answer, so the check does not reveal what exists).
 */
export async function resolveLink(ctx: ClientRequestCtx, link: ClientRequestLink): Promise<ClientRequestLinkSummary> {
  const module = linkModuleOf(link.type);
  if (module === null) throw invalid('type_unknown');
  if (!ctx.permissions.has(`${module}.view` as never)) throw invalid('not_found');

  if (link.type === VOUCHER_LINK_TYPE) {
    try {
      const v = await accountingService.getVoucher({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor }, link.id);
      return { number: v.number, date: v.date, counterpartyName: v.narration ? v.narration.slice(0, 200) : null, amount: v.total };
    } catch (err) {
      if (err instanceof AppError && err.reason === 'ACCOUNTING_VOUCHER_NOT_FOUND') throw invalid('not_found');
      throw err;
    }
  }

  try {
    const { summary } = await getReviewAdapter(link.type).load(ctx, link.id, { lock: false });
    return { number: summary.documentNumber, date: summary.documentDate, counterpartyName: summary.counterpartyName, amount: summary.amount };
  } catch (err) {
    if (err instanceof AppError && err.reason === 'REVIEW_DOCUMENT_NOT_FOUND') throw invalid('not_found');
    if (err instanceof AppError && (err.reason === 'REVIEW_TYPE_UNKNOWN' || err.reason === 'REVIEW_TYPE_NOT_REVIEWABLE')) throw invalid('type_unknown');
    throw err;
  }
}
