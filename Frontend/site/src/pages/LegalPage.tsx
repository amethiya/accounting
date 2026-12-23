import { WEBSITE_LEAD_RETENTION_MONTHS } from '@books/shared';
import { useTranslation } from 'react-i18next';

import { PageIntro } from '../shared/ui/PageIntro.js';

const SECTIONS = { privacy: ['s1', 's2', 's3', 's4', 's5'], terms: ['s1', 's2', 's3', 's4'] } as const;

type Key = `s${1 | 2 | 3 | 4 | 5}.${'title' | 'body'}`;

export function LegalPage({ doc }: { doc: 'privacy' | 'terms' }) {
  const { t } = useTranslation('legal');
  const text = (key: Key) => t(`${doc}.${key}` as 'privacy.s3.body', { months: WEBSITE_LEAD_RETENTION_MONTHS });
  return (
    <>
      <PageIntro title={t(`${doc}.title`)} lead={t(`${doc}.lead`)}>
        {/* Remove this line once a lawyer has approved the text. */}
        <p className="mt-6 inline-block rounded bg-warning-subtle px-3 py-2 text-md font-medium text-warning">{t('draft')}</p>
      </PageIntro>
      <div className="page flex flex-col gap-10 pb-20 md:pb-28">
        {SECTIONS[doc].map((id) => (
          <section key={id}>
            <h2 className="text-h3 font-semibold">{text(`${id}.title`)}</h2>
            <p className="mt-2 max-w-prose text-body text-text-muted">{text(`${id}.body`)}</p>
          </section>
        ))}
        <p className="text-sm text-text-subtle">{t('updated')}</p>
      </div>
    </>
  );
}
