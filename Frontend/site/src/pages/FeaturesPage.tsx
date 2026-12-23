import { useTranslation } from 'react-i18next';

import { Closing } from '../shared/ui/Closing.js';
import { PageIntro } from '../shared/ui/PageIntro.js';
import type { ScreenName } from '../shared/ui/Screen.js';
import { ScreenRows } from '../shared/ui/ScreenRows.js';

const AREAS = [
  ['statement', 'parties'],
  ['sales', 'invoices'],
  ['purchase', 'bills'],
  ['stock', 'stock'],
  ['owed', 'receivables'],
  ['gst', 'gst'],
  ['reports', 'profit'],
  ['control', 'audit'],
] as const satisfies readonly (readonly [string, ScreenName])[];

export function FeaturesPage() {
  const { t } = useTranslation('pages');
  return (
    <>
      <PageIntro title={t('features.title')} lead={t('features.lead')} />
      <ScreenRows rows={AREAS.map(([id, screen]) => ({ id, screen, title: t(`features.${id}.title`), body: t(`features.${id}.body`), alt: t(`features.${id}.alt`) }))} />
      <Closing />
    </>
  );
}
