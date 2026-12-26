import { lateInterestTermList } from '@books/shared';
import type { LateInterestTermBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

/** T-6703: the yearly rates behind the interest-on-late-payments report. */
export const listLateInterestTerms = (signal?: AbortSignal) => moduleGet('/late-interest/terms', lateInterestTermList, {}, signal);
export const saveLateInterestTerm = (body: LateInterestTermBody) => moduleSend('PUT', '/late-interest/terms', lateInterestTermList, body);
export const removeLateInterestTerm = (id: string, version: number) => moduleSend('POST', `/late-interest/terms/${id}/remove`, lateInterestTermList, { version });
