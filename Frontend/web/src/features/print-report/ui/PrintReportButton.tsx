import type { ReportKey } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Printer } from 'lucide-react';

import { reportIsStock, useReportCatalogItem } from '../../../entities/report/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { printReport } from '../../../shared/api/reports.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { Button, toast } from '../../../shared/ui/index.js';

export interface PrintReportButtonProps {
  reportKey: ReportKey;
  /** The page's current parameters, as sent to export. */
  params: Record<string, unknown>;
}

/**
 * The Print button (T-1721 D6). Asks the server for the PDF and opens it in a new tab so the browser's print
 * dialog is one click away. The tab is opened at click time (before the request) so a popup blocker allows it;
 * if it is blocked anyway the PDF is downloaded instead and a toast says so. Shown only when `canPrint`.
 */
export function PrintReportButton({ reportKey, params }: PrintReportButtonProps) {
  const { t } = useAppTranslation('reports');
  const item = useReportCatalogItem(reportKey);

  const mutation = useMutation({
    mutationFn: async () => {
      const tab = window.open('', '_blank');
      try {
        const file = await printReport(reportKey, reportIsStock(reportKey), params);
        return { tab, file };
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
    onSuccess: ({ tab, file }) => {
      if (!tab) {
        saveBlob(file.blob, file.contentDisposition, `${reportKey}.pdf`);
        toast({ tone: 'info', title: t('print.blocked') });
        return;
      }
      const url = URL.createObjectURL(file.blob);
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    onError: (error) => {
      toast({ tone: 'danger', title: t('print.error'), ...(error instanceof ApiError ? { description: translateApiError(error) } : {}) });
    },
  });

  if (!item?.canPrint) return null;
  return (
    <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
      <Printer aria-hidden="true" className="h-4 w-4" />
      {mutation.isPending ? t('print.preparing') : t('print.action')}
    </Button>
  );
}
