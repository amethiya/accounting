import { ArrowRight, BarChart3, Boxes, HandCoins, Landmark, Percent, ReceiptText, ShoppingCart, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { cn } from '../shared/lib/cn.js';
import { useLocale } from '../shared/lib/useLocale.js';
import { ButtonLink } from '../shared/ui/ButtonLink.js';
import { Closing } from '../shared/ui/Closing.js';
import { Screen } from '../shared/ui/Screen.js';
import { LedgerHero } from '../widgets/ledger-scene/LedgerHero.js';

type Kind = 'customer' | 'supplier' | 'charges' | 'ask';

/** Lines as banks really write them, from the app's sample statement. Bank narration is never translated. */
const LINES: { bank: string; name: string | null; kind: Kind; amount: string; out?: boolean }[] = [
  { bank: 'NEFT CR SHARMA TRADERS UTR123', name: 'Sharma Traders', kind: 'customer', amount: '12,000.00' },
  { bank: 'UPI/DR/4182/BHARATSUPP/OKAXIS', name: 'Bharat Suppliers', kind: 'supplier', amount: '5,250.00', out: true },
  { bank: 'SMS CHRG Q3 INCL GST', name: 'Bank Charges', kind: 'charges', amount: '17.70', out: true },
  { bank: 'CLG 123456', name: null, kind: 'ask', amount: '5,000.00' },
];

const INSIDE: { id: 'bank' | 'sales' | 'purchase' | 'expenses' | 'stock' | 'gst' | 'owed' | 'reports'; icon: LucideIcon }[] = [
  { id: 'bank', icon: Landmark },
  { id: 'sales', icon: ReceiptText },
  { id: 'purchase', icon: ShoppingCart },
  { id: 'expenses', icon: Wallet },
  { id: 'stock', icon: Boxes },
  { id: 'gst', icon: Percent },
  { id: 'owed', icon: HandCoins },
  { id: 'reports', icon: BarChart3 },
];

function SortTable() {
  const { t } = useTranslation('pages');
  return (
    <div className="mt-12 overflow-hidden rounded-lg border border-border bg-surface">
      <div className="hidden grid-cols-[minmax(0,5fr)_40px_minmax(0,5fr)_130px] gap-4 border-b border-border px-6 py-4 text-sm font-semibold text-text-muted md:grid">
        <span>{t('home.sort.bank')}</span>
        <span />
        <span>{t('home.sort.books')}</span>
      </div>
      <ul className="divide-y divide-border">
        {LINES.map((line) => (
          <li
            key={line.bank}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,5fr)_40px_minmax(0,5fr)_130px] md:px-6 md:py-5"
          >
            <code className="col-span-2 break-words font-mono text-sm text-text-muted md:col-span-1">{line.bank}</code>
            <ArrowRight className="hidden h-5 w-5 text-primary md:block" aria-hidden="true" />
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={cn('text-lg font-semibold', line.name ? 'text-text' : 'text-text-muted')}>{line.name ?? t('home.sort.askName')}</span>
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', line.kind === 'ask' ? 'bg-warning-subtle text-warning' : 'bg-primary-subtle text-primary')}>
                {t(`home.sort.${line.kind}`)}
              </span>
            </span>
            <span className={cn('text-right text-md font-semibold tabular-nums', line.out ? 'text-text' : 'text-success')}>{`${line.out ? '−' : '+'} ₹${line.amount}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HomePage() {
  const { t } = useTranslation(['pages', 'common']);
  const { to } = useLocale();
  return (
    <>
      <LedgerHero alt={t('pages:home.sceneAlt')}>
        <h1 className="text-h1 font-semibold">{t('pages:home.title')}</h1>
        <p className="mt-6 max-w-[46ch] text-lead text-text-muted">{t('pages:home.lead')}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink to={to('contact')}>{t('common:cta.demo')}</ButtonLink>
          <ButtonLink to={to('how')} tone="secondary">
            {t('common:cta.how')}
          </ButtonLink>
        </div>
      </LedgerHero>

      <section className="border-t border-border">
        <div className="page py-16 md:py-24">
          <h2 className="text-h2 font-semibold">{t('pages:home.sort.title')}</h2>
          <p className="mt-4 max-w-prose text-body text-text-muted">{t('pages:home.sort.body')}</p>
          <SortTable />
        </div>
      </section>

      <section className="border-t border-border bg-background">
        <div className="page py-16 md:py-24">
          <h2 className="text-h2 font-semibold">{t('pages:home.two.title')}</h2>
          <p className="mt-4 max-w-prose text-body text-text-muted">{t('pages:home.two.body')}</p>
          <div className="mt-12 grid gap-10 md:grid-cols-2 md:gap-8">
            <figure>
              <Screen name="dashboard" alt={t('pages:home.two.ownerAlt')} />
              <figcaption className="mt-4 text-body font-semibold">{t('pages:home.two.owner')}</figcaption>
            </figure>
            <figure className="md:mt-16">
              <Screen name="review" alt={t('pages:home.two.accountantAlt')} />
              <figcaption className="mt-4 text-body font-semibold">{t('pages:home.two.accountant')}</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="page grid gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <h2 className="text-h2 font-semibold">{t('pages:home.inside.title')}</h2>
            <Link to={to('features')} className="mt-6 inline-flex min-h-11 items-center gap-2 text-body font-semibold text-primary hover:underline">
              {t('pages:home.inside.all')}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
          <ul className="grid border-t border-border sm:grid-cols-2 sm:gap-x-10">
            {INSIDE.map(({ id, icon: Icon }) => (
              <li key={id} className="flex min-h-16 items-center gap-4 border-b border-border text-body font-medium">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                {t(`pages:home.inside.${id}`)}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="page pb-16 md:pb-24">
        <div className="max-w-prose border-l-4 border-warning pl-6">
          <h2 className="text-h3 font-semibold">{t('pages:home.honest.title')}</h2>
          <p className="mt-3 text-body text-text-muted">{t('pages:home.honest.body')}</p>
        </div>
      </section>

      <Closing />
    </>
  );
}
