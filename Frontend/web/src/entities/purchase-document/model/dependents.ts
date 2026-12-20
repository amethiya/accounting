import { ApiError } from '../../../shared/api/client.js';

/** True when the error is the refusal that names the live documents made from this one (T-4207 D2). */
export function isDependentsError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.reason === 'PURCHASE_DOCUMENT_HAS_DEPENDENTS';
}
