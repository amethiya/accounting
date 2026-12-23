import type { ItrPackInfo, ItrPackSection } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';

import { useInvalidateItrPack } from '../../../entities/report/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { exportItrPack } from '../../../shared/api/reports.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '../../../shared/ui/index.js';

export interface ExportItrPackButtonProps {
  info: ItrPackInfo;
  sections: readonly ItrPackSection[];
  /** Only when the user changed the suggested ledgers. */
  interestLedgerIds: readonly string[] | undefined;
  disabled: boolean;
  describedBy?: string | undefined;
}

function Body({ info, sections, interestLedgerIds, onClose }: Omit<ExportItrPackButtonProps, 'disabled'> & { onClose: () => void }) {
  const { t } = useAppTranslation('reports');
  const refresh = useInvalidateItrPack(info.financialYear.id);
  const mutation = useMutation({
    mutationFn: () =>
      exportItrPack({ financialYearId: info.financialYear.id, sections: [...sections], ...(interestLedgerIds ? { interestLedgerIds: [...interestLedgerIds] } : {}) }),
    onSuccess: ({ blob, contentDisposition }) => {
      saveBlob(blob, contentDisposition, `ITR-working-papers_FY${info.financialYear.label}.xlsx`);
      toast({ tone: 'success', title: t('itrPack.downloaded') });
      void refresh();
      onClose();
    },
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate();
      }}
    >
      {mutation.error ? (
        <Alert tone="danger" title={t('export.error.title')} description={mutation.error instanceof ApiError ? translateApiError(mutation.error) : t('export.error.generic')} />
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border border-border bg-surface-muted p-3 text-sm">
        <dt className="text-text-muted">{t('itrPack.year')}</dt>
        <dd className="tabular-nums text-text">{info.financialYear.label}</dd>
        <dt className="text-text-muted">{t('itrPack.books')}</dt>
        <dd className="text-text">{t(info.provisional ? 'itrPack.provisional' : 'itrPack.final')}</dd>
        <dt className="text-text-muted">{t('itrPack.sheets')}</dt>
        <dd className="tabular-nums text-text">{sections.length}</dd>
      </dl>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
          {t('export.cancel')}
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />
          {mutation.isPending ? t('export.downloading') : t('export.download')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** "Download workbook" and its confirmation (T-2012 D3). Opening the dialog sends nothing; only its Download button does. */
export function ExportItrPackButton({ disabled, describedBy, ...props }: ExportItrPackButtonProps) {
  const { t } = useAppTranslation('reports');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" disabled={disabled} aria-describedby={describedBy} onClick={() => setOpen(true)}>
        <Download aria-hidden="true" className="h-4 w-4" />
        {t('itrPack.download')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('itrPack.confirmTitle')}</DialogTitle>
            <DialogDescription>{t('itrPack.confirmBody', { company: props.info.company.name })}</DialogDescription>
          </DialogHeader>
          <Body {...props} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
