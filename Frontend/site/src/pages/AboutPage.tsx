import { useTranslation } from 'react-i18next';

import { Closing } from '../shared/ui/Closing.js';
import { PageIntro } from '../shared/ui/PageIntro.js';

const VALUES = ['v1', 'v2', 'v3'] as const;

export function AboutPage() {
  const { t } = useTranslation('pages');
  return (
    <>
      <PageIntro title={t('about.title')}>
        <div className="mt-8 flex max-w-prose flex-col gap-5 text-lead text-text-muted">
          <p>{t('about.p1')}</p>
          <p>{t('about.p2')}</p>
          <p>{t('about.p3')}</p>
        </div>
      </PageIntro>
      <section className="border-t border-border bg-background">
        <div className="page py-16 md:py-24">
          <h2 className="text-h2 font-semibold">{t('about.believe')}</h2>
          <dl className="mt-10 border-t border-border">
            {VALUES.map((id) => (
              <div key={id} className="grid gap-2 border-b border-border py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-8">
                <dt className="text-h3 font-semibold">{t(`about.${id}.title`)}</dt>
                <dd className="max-w-prose text-body text-text-muted">{t(`about.${id}.body`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <Closing />
    </>
  );
}
