import { GST_ANNUAL_NEEDS, GST_ANNUAL_STATUSES, GST_RETURN_NOTE_MAX, saveGstAnnualReturnBody } from '@books/shared';
import type { PracticeGstAnnualResponse, PracticeGstAnnualRow } from '@books/shared';

import { useSaveGstAnnualReturn } from '../../../entities/gst/index.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { Drawer, RecordForm, toast } from '../../../shared/ui/index.js';

export interface AnnualReturnDrawerProps {
  row: PracticeGstAnnualRow;
  fy: number;
  yearLabel: string;
  can: PracticeGstAnnualResponse['can'];
  onClose: () => void;
}

/** Says whether one client needs the yearly return and where it stands. Filing itself happens on the GST portal. */
export function AnnualReturnDrawer({ row, fy, yearLabel, can, onClose }: AnnualReturnDrawerProps) {
  const { t } = useGstTranslation();
  const save = useSaveGstAnnualReturn(row.company.id, fy);
  const { version, ...record } = row.record;
  const isFiled = (v: { status: string }) => v.status === 'filed';
  const statuses = GST_ANNUAL_STATUSES.filter((s) => s !== 'filed' || (can.file && row.company.gstin !== null));

  return (
    <Drawer open onOpenChange={(open) => !open && !save.isPending && onClose()} title={row.company.name} description={t('gst:annual.form.description', { year: yearLabel })}>
      <RecordForm
        columns={1}
        schema={saveGstAnnualReturnBody}
        initial={{ ...record, need: record.need as string, status: record.status as string, filedOn: record.filedOn ?? '', arn: record.arn ?? '', note: record.note ?? '', expectedVersion: version }}
        onCancel={onClose}
        onSubmit={async (body) => {
          await save.mutateAsync(body);
          toast({ tone: 'success', title: t('gst:annual.form.saved') });
          onClose();
        }}
        fields={[
          {
            name: 'need',
            label: t('gst:annual.form.need'),
            hint: t('gst:annual.form.needHint'),
            kind: 'select',
            options: GST_ANNUAL_NEEDS.map((value) => ({ value, label: t(`gst:annual.form.needs.${value}`) })),
          },
          {
            name: 'status',
            label: t('gst:annual.form.status'),
            kind: 'select',
            options: statuses.map((value) => ({ value, label: t(`gst:annual.status.${value}`) })),
            ...(can.file ? {} : { hint: t('gst:annual.form.fileHint') }),
          },
          { name: 'filedOn', label: t('gst:annual.form.filedOn'), kind: 'date', required: true, show: isFiled },
          { name: 'arn', label: t('gst:annual.form.arn'), hint: t('gst:annual.form.arnHint'), kind: 'text', maxLength: 15, show: isFiled },
          { name: 'reconciliationFiled', label: t('gst:annual.form.reconciliation'), kind: 'checkbox', show: isFiled },
          { name: 'note', label: t('gst:annual.form.note'), kind: 'textarea', maxLength: GST_RETURN_NOTE_MAX },
        ]}
      />
    </Drawer>
  );
}
