import { useTranslation } from 'react-i18next';

import { useLocale } from '../shared/lib/useLocale.js';
import { ButtonLink } from '../shared/ui/ButtonLink.js';
import { PageIntro } from '../shared/ui/PageIntro.js';

export function NotFoundPage() {
  const { t } = useTranslation('common');
  const { to } = useLocale();
  return (
    <PageIntro title={t('notFound.title')} lead={t('notFound.body')}>
      <ButtonLink to={to('home')} className="mt-8">
        {t('notFound.home')}
      </ButtonLink>
    </PageIntro>
  );
}
