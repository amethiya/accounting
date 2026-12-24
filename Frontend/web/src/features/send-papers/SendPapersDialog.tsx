import { PORTAL_NOTE_MAX } from '@books/shared';
import type { PortalUploadKind, PortalUploadView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { PaperKindPicker } from './PaperKindPicker.js';
import { PapersPicker } from './PapersPicker.js';
import { MOST_PHOTOS_CHECKED, PhotoCheckDialog, isPhoto } from './PhotoCheckDialog.js';
import { useAiStatus } from '../../entities/ai/index.js';
import { recentPeriods, useInvalidatePapers, usePapersCompanyId, usualPeriod } from '../../entities/customer-paper/index.js';
import { sendPapers } from '../../shared/api/customerPortal.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatMonth } from '../../shared/lib/dates.js';
import { FormDialog, toast } from '../../shared/ui/index.js';

export interface SendPapersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chosen on the page before opening, such as a tap on "Bank statement". */
  kind?: PortalUploadKind | undefined;
  period?: string | undefined;
  /** Null when no accounting firm looks after this company. */
  accountant: string | null;
}

interface Values {
  kind: PortalUploadKind | '';
  period: string;
  files: File[];
  note: string;
}

/** Pick, drop or photograph papers, say what they are and which month they belong to, send. Checked here first; the server's answer decides. */
export function SendPapersDialog({ open, onOpenChange, kind, period, accountant }: SendPapersDialogProps) {
  const { t, i18n } = useAppTranslation('portal');
  const companyId = usePapersCompanyId();
  const invalidate = useInvalidatePapers();
  const ai = useAiStatus();
  const [toCheck, setToCheck] = useState<PortalUploadView[]>([]);
  /** Sending the blurred ones again starts with the same kind and month. */
  const [again, setAgain] = useState<{ kind: PortalUploadKind; period: string } | null>(null);
  const send = useMutation({
    mutationFn: ({ kind: chosen, period: month, note, files }: Values & { kind: PortalUploadKind }) =>
      sendPapers(companyId, { kind: chosen, period: month, ...(note.trim() ? { note: note.trim() } : {}) }, files),
  });

  async function submit(values: Values) {
    if (values.kind === '') return;
    const { files: sent, duplicates } = await send.mutateAsync({ ...values, kind: values.kind });
    if (sent.length > 0) toast({ tone: 'success', title: t('send.done', { count: sent.length }), ...(duplicates.length > 0 ? { description: t('send.duplicates', { count: duplicates.length }) } : {}) });
    else toast({ tone: 'info', title: t('send.allDuplicates') });
    void invalidate();
    setAgain(null);
    onOpenChange(false);
    if (ai.ready) setToCheck(sent.filter(isPhoto).slice(0, MOST_PHOTOS_CHECKED));
  }

  if (toCheck.length > 0) {
    return (
      <PhotoCheckDialog
        photos={toCheck}
        onClose={() => setToCheck([])}
        onSendAgain={() => {
          const [first] = toCheck;
          if (first) setAgain({ kind: first.kind, period: first.period });
          setToCheck([]);
        }}
      />
    );
  }

  return (
    <FormDialog
      size="lg"
      open={open || again !== null}
      onClose={() => {
        setAgain(null);
        onOpenChange(false);
      }}
      title={t('send.title')}
      description={accountant ? t('send.description', { accountant }) : t('send.descriptionNoFirm')}
      submitLabel={({ files }) => (files.length > 0 ? t('send.submit', { count: files.length }) : t('send.submitNone'))}
      initialValues={{ kind: again?.kind ?? kind ?? '', period: again?.period ?? period ?? usualPeriod(), files: [], note: '' } as Values}
      onSubmit={(_, { values }) => submit(values)}
      fields={[
        {
          name: 'kind',
          type: 'custom',
          label: t('send.kindLabel'),
          required: t('send.kindMissing'),
          render: ({ value, onChange }) => <PaperKindPicker value={value as Values['kind']} onChange={onChange} />,
        },
        { name: 'period', type: 'select', label: t('send.monthLabel'), hint: t('send.monthHint'), options: recentPeriods().map((p) => ({ value: p, label: formatMonth(p, i18n.language) })) },
        { name: 'files', type: 'custom', label: t('send.chosen'), required: true, render: ({ value, onChange }) => <PapersPicker value={value as File[]} onChange={onChange} /> },
        { name: 'note', type: 'text', label: t('send.noteLabel'), hint: t('send.noteHint'), validation: { maxLength: PORTAL_NOTE_MAX } },
      ]}
    />
  );
}
