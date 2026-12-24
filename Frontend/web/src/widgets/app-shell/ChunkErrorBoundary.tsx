import { AlertTriangle } from 'lucide-react';
import { Component, type ReactNode } from 'react';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

/** True when a render error came from a lazy route chunk that failed to download (T-4219 D2). */
function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed/i.test(
      error.message,
    )
  );
}

function ChunkErrorState() {
  const { t } = useAppTranslation('common');
  return (
    <EmptyState
      icon={AlertTriangle}
      title={t('chunkError.title')}
      description={t('chunkError.body')}
      action={<Button onClick={() => window.location.reload()}>{t('chunkError.reload')}</Button>}
    />
  );
}

interface State {
  error: Error | null;
}

/**
 * Catches only a failed route-chunk download (a deploy or a dropped network) and offers a reload.
 * Any other error is re-thrown so it keeps reaching the router's own error handling.
 */
export class ChunkErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!isChunkLoadError(error)) throw error;
    return <ChunkErrorState />;
  }
}
