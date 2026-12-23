import { BookOpenCheck, FileUp, ListChecks, SearchCheck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { cn } from '../shared/lib/cn.js';
import { Closing } from '../shared/ui/Closing.js';
import { PageIntro } from '../shared/ui/PageIntro.js';
import { Screen } from '../shared/ui/Screen.js';

type Who = 'owner' | 'app' | 'accountant';
const STEPS: { id: 'upload' | 'sort' | 'confirm' | 'review' | 'books'; who: Who; icon: LucideIcon }[] = [
  { id: 'upload', who: 'owner', icon: FileUp },
  { id: 'sort', who: 'app', icon: Users },
  { id: 'confirm', who: 'owner', icon: ListChecks },
  { id: 'review', who: 'accountant', icon: SearchCheck },
  { id: 'books', who: 'app', icon: BookOpenCheck },
];
const WHO: Record<Who, string> = {
  owner: 'bg-primary text-primary-foreground',
  app: 'bg-surface text-text border-2 border-primary',
  accountant: 'bg-success text-success-foreground',
};

export function HowPage() {
  const { t } = useTranslation('pages');
  return (
    <>
      <PageIntro title={t('how.title')} lead={t('how.lead')} />
      <section className="border-y border-border bg-background">
        <div className="page py-12 md:py-16">
          <ol className="grid lg:grid-cols-5 lg:gap-6">
            {STEPS.map(({ id, who, icon: Icon }, i) => (
              <li key={id} className="relative flex gap-5 pb-10 last:pb-0 lg:flex-col lg:pb-0">
                {/* The line that joins one step to the next: down on a phone, across on a wide screen. */}
                {i < STEPS.length - 1 ? (
                  <span aria-hidden="true" className="absolute left-7 top-14 h-[calc(100%-56px)] w-0.5 bg-border-strong lg:left-14 lg:top-7 lg:h-0.5 lg:w-[calc(100%-32px)]" />
                ) : null}
                <span className={cn('relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full', WHO[who])}>
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-text-muted">{t(`how.${who}`)}</p>
                  <h2 className="mt-1 text-lg font-semibold">{t(`how.steps.${id}.title`)}</h2>
                  <p className="mt-2 max-w-[44ch] text-md text-text-muted">{t(`how.steps.${id}.body`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section className="page grid gap-10 py-16 md:grid-cols-2 md:gap-8 md:py-24">
        <figure>
          <Screen name="review" alt={t('how.queueAlt')} />
          <figcaption className="mt-4 text-body font-semibold">{t('how.steps.review.title')}</figcaption>
        </figure>
        <figure>
          <Screen name="profit" alt={t('how.resultAlt')} />
          <figcaption className="mt-4 text-body font-semibold">{t('how.steps.books.title')}</figcaption>
        </figure>
      </section>
      <Closing />
    </>
  );
}
