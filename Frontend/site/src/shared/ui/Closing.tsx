import { useTranslation } from 'react-i18next';

import { ButtonLink } from './ButtonLink.js';
import { useLocale } from '../lib/useLocale.js';

/** The last thing on every selling page: one ask. */
export function Closing() {
  const { t } = useTranslation('common');
  const { to } = useLocale();
  return (
    <section className="bg-sidebar text-sidebar-foreground">
      <div className="page flex flex-col gap-8 py-16 md:flex-row md:items-center md:justify-between md:py-24">
        <div>
          <h2 className="max-w-[20ch] text-h2 font-semibold">{t('closing.title')}</h2>
          <p className="mt-4 text-body text-sidebar-muted">{t('closing.body')}</p>
        </div>
        <ButtonLink to={to('contact')} className="self-start md:self-auto">
          {t('cta.demo')}
        </ButtonLink>
      </div>
    </section>
  );
}
