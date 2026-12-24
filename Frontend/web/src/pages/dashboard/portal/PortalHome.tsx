import type { ClientHomeView, PortalUploadKind } from '@books/shared';
import { Boxes, ChartNoAxesCombined, FilePlus2, PackagePlus, ShoppingBag, Upload } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';

import { MonthsDueCard } from './MonthsDueCard.js';
import { SendAgainCard } from './SendAgainCard.js';
import { SendPapersCard } from './SendPapersCard.js';
import { SignOffWaitingCard } from './SignOffWaitingCard.js';
import { WhatsAppNote, usePapersCompanyId, usePapersSummary } from '../../../entities/customer-paper/index.js';
import { AgreementCard } from '../../../features/ask-ai/index.js';
import { SendPapersDialog } from '../../../features/send-papers/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { Button, PageHeader, Skeleton } from '../../../shared/ui/index.js';
import { BusinessNoteCard } from '../../../widgets/ai-business-note/index.js';
import { useVisibleNav } from '../../../widgets/app-shell/index.js';
import { DashboardChart } from '../../../widgets/dashboard-charts/index.js';
import { PapersByMonth } from '../../../widgets/papers-by-month/index.js';
import { useDrillDown } from '../business/drillDown.js';
import { TopListsCard } from '../business/TopListsCard.js';
import { ClientKpiStrip } from '../ClientHome/ClientKpiStrip.js';
import { NeedsYouList } from '../ClientHome/NeedsYouList.js';
import { useClientHomeModel } from '../ClientHome/useClientHome.js';
import { firstNameOf, greetingPart, visibleLeafIds } from '../homeModel.js';
import type { NavLeafId } from '../homeModel.js';

// The chart pulls in the charting library, so it loads after the first paint.
const TrendCard = lazy(() => import('../business/TrendCard.js').then((m) => ({ default: m.TrendCard })));

const SHORTCUTS: { id: 'sale' | 'purchase' | 'item' | 'stock' | 'reports'; to: string; needs: string; leaf: NavLeafId; icon: LucideIcon }[] = [
  { id: 'sale', to: '/sales/invoices/new', needs: 'sales.create', leaf: 'invoices', icon: FilePlus2 },
  { id: 'purchase', to: '/purchase/bills/new', needs: 'purchase.create', leaf: 'bills', icon: ShoppingBag },
  { id: 'item', to: '/masters/items', needs: 'masters.create', leaf: 'items', icon: PackagePlus },
  { id: 'stock', to: '/inventory/stock', needs: 'inventory.view', leaf: 'stock', icon: Boxes },
  { id: 'reports', to: '/reports', needs: 'reports.view', leaf: 'reports', icon: ChartNoAxesCombined },
];

const CHARTS = ['salesVsLastYear', 'moneyInOut', 'topCustomers'] as const;

/**
 * The home of an accountant's customer: send papers, see what is still missing and what must be sent again, then their own
 * sales, purchases and money in figures and charts. Every part leaves itself out when the server withholds it.
 */
export function PortalHome({ home }: { home: ClientHomeView }) {
  const { t, i18n } = useAppTranslation(['portal', 'dashboard']);
  const user = useSessionStore((s) => s.user);
  const companyName = useSessionStore((s) => s.via?.name ?? '');
  const permissions = useSessionStore((s) => s.permissions);
  const visible = visibleLeafIds(useVisibleNav());
  const companyId = usePapersCompanyId();
  const summary = usePapersSummary();
  const links = useDrillDown();
  const { items } = useClientHomeModel(home);
  const [sending, setSending] = useState<{ kind?: PortalUploadKind; period?: string } | null>(null);
  const accountant = summary.data?.accountant ?? home.context.managingFirm?.name ?? null;
  const send = (kind: PortalUploadKind, period?: string) => setSending(period ? { kind, period } : { kind });
  const shortcuts = SHORTCUTS.filter((s) => permissions.includes(s.needs) && visible.has(s.leaf));

  return (
    <>
      <PageHeader
        title={t(`dashboard:greeting.${greetingPart(new Date())}`, { name: firstNameOf(user?.fullName) || t('dashboard:greeting.fallback') })}
        description={companyName}
        primaryAction={
          <Button type="button" onClick={() => setSending({})}>
            <Upload aria-hidden="true" className="h-4 w-4" />
            {t('portal:send.open')}
          </Button>
        }
      />
      <SendPapersCard accountant={accountant} onPick={send} />
      <WhatsAppNote from={{ companyId }} />
      <SendAgainCard onSend={send} />
      <SignOffWaitingCard />
      <MonthsDueCard onSend={send} />
      {items.length > 0 ? <NeedsYouList items={items} showSubmissions={visible.has('submissions')} showRequests={visible.has('requests')} /> : null}
      {shortcuts.length > 0 ? (
        <nav aria-label={t('portal:home.shortcuts')} className="flex flex-wrap gap-2">
          {shortcuts.map(({ id, to, icon: Icon }) => (
            <Button key={id} asChild variant="outline">
              <Link to={to}>
                <Icon aria-hidden="true" className="h-4 w-4" />
                {t(`portal:home.shortcut.${id}`)}
              </Link>
            </Button>
          ))}
        </nav>
      ) : null}
      <ClientKpiStrip />
      <BusinessNoteCard />
      {summary.isPending ? <Skeleton className="h-64 w-full" /> : summary.data ? <PapersByMonth months={summary.data.months} onSend={send} /> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Suspense fallback={<Skeleton className="h-80 w-full lg:col-span-2" />}>
          <TrendCard links={links} locale={i18n.language} />
        </Suspense>
        <TopListsCard period="thisFy" />
      </div>
      {/* The third chart takes the whole row. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2">
        {CHARTS.map((key) => (
          <DashboardChart key={key} chart={key} period="thisFy" />
        ))}
      </div>
      <AgreementCard />
      <SendPapersDialog open={sending !== null} onOpenChange={(open) => !open && setSending(null)} kind={sending?.kind} period={sending?.period} accountant={accountant} />
    </>
  );
}
