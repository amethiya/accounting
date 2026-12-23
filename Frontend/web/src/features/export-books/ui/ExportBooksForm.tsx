import { Download } from 'lucide-react';
import type { ReactNode } from 'react';

import { downloadBooks } from '../../../shared/api/imports.js';
import type { BooksExportParams } from '../../../shared/api/imports.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { Button, Card, Form, asTyped, toast } from '../../../shared/ui/index.js';

export interface ExportBooksFormProps {
  from: string;
  to: string;
  /** The date choice, which the page keeps in the address. */
  dates: ReactNode;
  /** Export this company instead of the open one: a firm exporting one client's data (T-2623). */
  companyId?: string | undefined;
}

type Values = Pick<BooksExportParams, 'format' | 'masters'>;

/** Which software, which dates, with or without the account and item lists; then the file (`exports.export`). */
export function ExportBooksForm({ from, to, dates, companyId }: ExportBooksFormProps) {
  const { t } = useBookImportTranslation();

  async function download({ format, masters }: Values) {
    const { blob, contentDisposition } = await downloadBooks({ format, from, to, masters }, companyId);
    saveBlob(blob, contentDisposition, format === 'tally_xml' ? 'books.xml' : 'books.xlsx');
    toast({ tone: 'success', title: t('bookImport:export.toast') });
  }

  return (
    <Card className="p-4 sm:p-6">
      <Form
        columns={1}
        initialValues={{ format: 'tally_xml', masters: true } as Values}
        toBody={asTyped}
        onSubmit={download}
        sections={[
          {
            title: t('bookImport:export.format'),
            fields: [
              {
                name: 'format',
                type: 'radioCards',
                label: t('bookImport:export.software'),
                options: [
                  { value: 'tally_xml', label: t('bookImport:export.tally_xml'), description: t('bookImport:export.tallyHint') },
                  { value: 'excel', label: t('bookImport:export.excel'), description: t('bookImport:export.excelHint') },
                ],
              },
            ],
          },
          {
            title: t('bookImport:export.period'),
            fields: [{ name: 'masters', type: 'checkbox', label: t('bookImport:export.masters'), hint: t('bookImport:export.mastersHint') }],
            content: () => dates,
          },
        ]}
        actions={({ busy }) => (
          <Button type="submit" className="self-start" loading={busy}>
            <Download aria-hidden="true" className="size-4" />
            {t('bookImport:export.download')}
          </Button>
        )}
      >
        {() => <p className="text-sm text-text-muted">{t('bookImport:export.limits')}</p>}
      </Form>
    </Card>
  );
}
