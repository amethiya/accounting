import { tdsTaxYearLabel } from '@books/shared';
import type { TdsSummaryView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';

import { exportTdsQuarter } from '../../../shared/api/tds.js';
import type { TdsPeriod } from '../../../shared/api/tds.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';
import { exportProblems } from '../model/exportProblems.js';

/** Downloads the quarter's working paper after a confirm that lists what is still missing. Hidden without `tds.export`. */
export function ExportTdsButton({ period, summary }: { period: TdsPeriod; summary: TdsSummaryView | undefined }) {
  const { t } = useTdsTranslation();
  const allowed = usePermission('tds.export');
  const [open, setOpen] = useState(false);
  const download = useMutation({
    mutationFn: async () => {
      const file = await exportTdsQuarter(period);
      saveBlob(file.blob, file.contentDisposition, `${period.kind}-${period.taxYear}-${period.quarter}.xlsx`);
    },
  });
  if (!allowed) return null;
  const problems = summary ? exportProblems(summary) : [];

  async function confirm() {
    try {
      await download.mutateAsync();
    } catch (error) {
      toast({ tone: 'danger', title: t('tds:export.failed'), description: translateApiError(error) });
    }
    setOpen(false);
  }

  return (
    <>
      <Button type="button" variant="outline" disabled={!summary} onClick={() => setOpen(true)}>
        <Download aria-hidden="true" className="size-4" />
        {t('tds:export.button')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('tds:export.title', { form: summary?.form ?? '', quarter: period.quarter, year: tdsTaxYearLabel(period.taxYear) })}
        description={t('tds:export.description')}
        confirmLabel={t('tds:export.confirm')}
        pending={download.isPending}
        onConfirm={confirm}
        consequences={
          problems.length > 0 ? (
            <ul className="list-disc pl-5">
              {problems.map((p) => (
                <li key={p.key}>{t(`tds:export.problem.${p.key}`, { count: p.count })}</li>
              ))}
            </ul>
          ) : undefined
        }
      />
    </>
  );
}
