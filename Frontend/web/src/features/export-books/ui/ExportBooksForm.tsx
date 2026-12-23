import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { downloadBooks } from '../../../shared/api/imports.js';
import type { BooksExportParams } from '../../../shared/api/imports.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { Alert, Button, Checkbox, RadioCards, SectionCard, toast } from '../../../shared/ui/index.js';

export interface ExportBooksFormProps {
  from: string;
  to: string;
  /** The date choice, which the page keeps in the address. */
  dates: ReactNode;
  /** Export this company instead of the open one: a firm exporting one client's data (T-2623). */
  companyId?: string | undefined;
}

/** Which software, which dates, with or without the account and item lists; then the file (`exports.export`). */
export function ExportBooksForm({ from, to, dates, companyId }: ExportBooksFormProps) {
  const { t } = useBookImportTranslation();
  const [format, setFormat] = useState<BooksExportParams['format']>('tally_xml');
  const [masters, setMasters] = useState(true);
  const download = useMutation({
    mutationFn: () => downloadBooks({ format, from, to, masters }, companyId),
    onSuccess: ({ blob, contentDisposition }) => {
      saveBlob(blob, contentDisposition, format === 'tally_xml' ? 'books.xml' : 'books.xlsx');
      toast({ tone: 'success', title: t('bookImport:export.toast') });
    },
  });

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!download.isPending) download.mutate();
      }}
    >
      <SectionCard title={t('bookImport:export.format')}>
        <RadioCards
          aria-label={t('bookImport:export.format')}
          value={format}
          onValueChange={(next) => setFormat(next as BooksExportParams['format'])}
          options={[
            { value: 'tally_xml', label: t('bookImport:export.tally_xml'), description: t('bookImport:export.tallyHint') },
            { value: 'excel', label: t('bookImport:export.excel'), description: t('bookImport:export.excelHint') },
          ]}
        />
      </SectionCard>
      <SectionCard title={t('bookImport:export.period')} bodyClassName="flex flex-col gap-4">
        {dates}
        <Checkbox label={t('bookImport:export.masters')} hint={t('bookImport:export.mastersHint')} checked={masters} onChange={(e) => setMasters(e.target.checked)} />
      </SectionCard>
      <p className="text-sm text-text-muted">{t('bookImport:export.limits')}</p>
      {download.isError ? <Alert tone="danger" title={translateApiError(download.error)} /> : null}
      <Button type="submit" className="self-start" loading={download.isPending}>
        <Download aria-hidden="true" className="size-4" />
        {t('bookImport:export.download')}
      </Button>
    </form>
  );
}
