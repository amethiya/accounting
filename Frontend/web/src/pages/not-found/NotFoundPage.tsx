import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

const isApplePlatform = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

/**
 * Any address no route matches (T-4006 D6). Rendered inside the app shell, so a signed-in user keeps
 * the sidebar and top bar; a signed-out visitor is sent to sign in by the shell's auth guard first.
 */
export function NotFoundPage() {
  const { t } = useAppTranslation('common');
  return (
    <EmptyState
      icon={Compass}
      title={t('notFound.title')}
      description={t('notFound.body')}
      action={
        <Button asChild>
          <Link to="/">{t('notFound.home')}</Link>
        </Button>
      }
      secondaryAction={
        <span className="text-sm text-text-muted">{t('notFound.hint', { shortcut: isApplePlatform ? '⌘ K' : 'Ctrl K' })}</span>
      }
    />
  );
}
