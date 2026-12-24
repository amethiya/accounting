import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, EmptyState } from '../../shared/ui/index.js';

/** Any address no route matches, inside the app shell so the menu stays. */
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
    />
  );
}
