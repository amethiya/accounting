import { findReviewDocumentType } from '@books/shared';

import type { ReviewAdapter } from './review.types.js';
import { AppError } from '../../common/errors.js';

/**
 * T-1001 D3/D16 — one adapter per document type, registered once at module
 * load. Registration throws (a programming error, at boot) if the type is not
 * a known, `reviewable` and `available` type, if the adapter's module differs
 * from the registry's, or if the type is already registered. `statement_batch`
 * is a gate type, never reviewable.
 */
const adapters = new Map<string, ReviewAdapter>();

export function registerReviewAdapter(adapter: ReviewAdapter): void {
  const def = findReviewDocumentType(adapter.type);
  if (!def) throw new Error(`Review adapter "${adapter.type}": not a known document type.`);
  if (!def.reviewable || !def.available) throw new Error(`Review adapter "${adapter.type}": the type is not reviewable and available.`);
  if (def.module !== adapter.module) {
    throw new Error(`Review adapter "${adapter.type}": module "${adapter.module}" differs from the registry's "${def.module}".`);
  }
  if (adapters.has(adapter.type)) throw new Error(`Review adapter "${adapter.type}" is already registered.`);
  adapters.set(adapter.type, adapter);
}

/** Every registered adapter (read-only view, for the engine's own-document visibility filter). */
export const listReviewAdapters = (): ReviewAdapter[] => [...adapters.values()];

/** REVIEW_TYPE_UNKNOWN for a type the registry does not know; REVIEW_TYPE_NOT_REVIEWABLE for a known one with no adapter. */
export function getReviewAdapter(documentType: string): ReviewAdapter {
  if (!findReviewDocumentType(documentType)) throw new AppError('REVIEW_TYPE_UNKNOWN', { documentType });
  const adapter = adapters.get(documentType);
  if (!adapter) throw new AppError('REVIEW_TYPE_NOT_REVIEWABLE', { documentType });
  return adapter;
}
