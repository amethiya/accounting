import { Alert } from '@books/ui';

import { ApiErrorState } from './ApiErrorState.js';
import { ApiError } from '../api/client.js';
import { translateApiError } from '../i18n/index.js';

export interface ReportErrorStateProps {
  error: unknown;
  onRetry: () => void;
  /** What could not be loaded, lowercase, e.g. "the trial balance". */
  what: string;
}

/**
 * A failed report read. A request the server refused for a reason the user can fix (a range
 * across two financial years, one that is too long, a bad date) shows that reason, translated,
 * in place; everything else (no company, no access, network) goes through `ApiErrorState`.
 */
export function ReportErrorState({ error, onRetry, what }: ReportErrorStateProps) {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.reason) {
    return <Alert tone="danger" title={translateApiError(error)} />;
  }
  return <ApiErrorState error={error} onRetry={onRetry} what={what} />;
}
