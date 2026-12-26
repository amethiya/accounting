import { DEFAULT_DASHBOARD_LAYOUT } from '@books/shared';
import type { DashboardChartKey, DashboardName, DashboardWidgetChoice, DashboardWidgetKey } from '@books/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';

import { useDashboardLayout, useSaveDashboardLayout } from '../../../entities/dashboard/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Checkbox,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  toast,
} from '../../../shared/ui/index.js';

/** Cards that are not one of the dashboard charts have their own title and description. */
const OTHER_CARDS = {
  trend: { title: 'business.trend.title', hint: 'business.trend.caption' },
  ageing: { title: 'business.ageing.title', hint: 'charts.choose.ageingHint' },
  topLists: { title: 'business.top.title', hint: 'business.top.description' },
  expenses: { title: 'business.expenses.title', hint: 'business.expenses.description' },
  gstReturn: { title: 'business.gst.title', hint: 'charts.choose.gstHint' },
  notices: { title: 'watch.notices.title', hint: 'watch.notices.hint' },
  taxDeducted: { title: 'watch.taxDeducted.title', hint: 'watch.taxDeducted.hint' },
  smallSuppliers: { title: 'watch.smallSuppliers.title', hint: 'watch.smallSuppliers.hint' },
  reviewAge: { title: 'practice.dash.ageing.title', hint: 'practice.dash.ageing.description' },
  clientHealth: { title: 'practice.dash.health.title', hint: 'practice.dash.health.description' },
} as const;

const wordsOf = (key: DashboardWidgetKey) =>
  key in OTHER_CARDS
    ? OTHER_CARDS[key as keyof typeof OTHER_CARDS]
    : ({ title: `charts.${key as DashboardChartKey}.title`, hint: `charts.${key as DashboardChartKey}.hint` } as const);

export function ChooseCardsSheet({ dashboard, onClose }: { dashboard: DashboardName; onClose: () => void }) {
  const { t } = useAppTranslation('dashboard');
  const saved = useDashboardLayout(dashboard).data;
  const save = useSaveDashboardLayout(dashboard);
  const [cards, setCards] = useState<DashboardWidgetChoice[]>(saved?.widgets ?? DEFAULT_DASHBOARD_LAYOUT[dashboard]);

  const setShown = (key: DashboardWidgetKey, shown: boolean) => setCards((list) => list.map((c) => (c.key === key ? { ...c, shown } : c)));
  const move = (index: number, by: 1 | -1) =>
    setCards((list) => {
      const next = [...list];
      next.splice(index + by, 0, ...next.splice(index, 1));
      return next;
    });

  function send(widgets: DashboardWidgetChoice[]) {
    save.mutate(
      { widgets },
      {
        onSuccess: () => {
          toast({ tone: 'success', title: t('charts.choose.saved') });
          onClose();
        },
      },
    );
  }

  return (
    <Sheet open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('charts.choose.title')}</SheetTitle>
          <SheetDescription>{t('charts.choose.description')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {save.isError ? <Alert tone="danger" className="mb-4" title={translateApiError(save.error)} /> : null}
          <ul className="divide-y divide-border">
            {cards.map((card, index) => {
              const words = wordsOf(card.key);
              const name = t(words.title);
              return (
                <li key={card.key} className="flex items-start justify-between gap-3 py-3">
                  <Checkbox checked={card.shown} disabled={save.isPending} label={name} hint={t(words.hint)} onChange={(e) => setShown(card.key, e.target.checked)} />
                  <span className="flex shrink-0">
                    <Button type="button" variant="ghost" size="icon" disabled={index === 0 || save.isPending} aria-label={t('charts.choose.up', { name })} onClick={() => move(index, -1)}>
                      <ArrowUp aria-hidden="true" className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={index === cards.length - 1 || save.isPending}
                      aria-label={t('charts.choose.down', { name })}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </SheetBody>
        <SheetFooter>
          {saved && !saved.isStandard ? (
            <Button type="button" variant="ghost" className="mr-auto" disabled={save.isPending} onClick={() => send([])}>
              {t('charts.choose.reset')}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('charts.choose.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} onClick={() => send(cards)}>
            {t('charts.choose.save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
