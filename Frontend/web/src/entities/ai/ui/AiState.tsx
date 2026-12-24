import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Spinner } from '../../../shared/ui/index.js';
import type { AiRunState } from '../model/useAiRun.js';

/** Waiting for the AI, or why there is no answer. Read out to people who cannot see the screen. */
export function AiState({ state, waitingText }: { state: AiRunState; waitingText?: string | undefined }) {
  const { t } = useAppTranslation('ai');
  return (
    <div aria-live="polite">
      {state.waiting ? (
        <p className="flex items-center gap-2 text-sm text-text-muted">
          <Spinner /> {waitingText ?? t('waiting')}
        </p>
      ) : state.failure ? (
        <Alert tone="warning" title={translateApiError(state.failure)} />
      ) : state.problem ? (
        <Alert tone="warning" title={t(`problem.${state.problem}`)} />
      ) : null}
    </div>
  );
}
