import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';

import { GstDriftDrawer } from './GstDriftDrawer.js';
import { useGstReturnPeriod } from '../../../entities/gst/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

export interface GstDriftBannerProps {
  returnType: 'gstr1' | 'gstr3b';
  period: string;
}

/**
 * "3 documents changed after this return was filed" (T-1914 D5): shown only when the period's drift count is above zero. The drawer
 * lists what was added, removed or changed since the snapshot taken when the return was prepared or filed.
 */
export function GstDriftBanner({ returnType, period }: GstDriftBannerProps) {
  const { t } = useGstTranslation();
  const query = useGstReturnPeriod(returnType, period);
  const [open, setOpen] = useState(false);
  const view = query.data;
  const count = view?.driftCount ?? 0;
  if (!view || count <= 0 || view.status === 'open') return null;

  return (
    <>
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-warning">
        <span className="flex items-center gap-2">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          {t(view.status === 'filed' ? 'gst:drift.bannerFiled' : 'gst:drift.bannerPrepared', { count })}
        </span>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          {t('gst:drift.view')}
        </Button>
      </div>
      <GstDriftDrawer open={open} onOpenChange={setOpen} returnType={returnType} period={period} status={view.status} />
    </>
  );
}
