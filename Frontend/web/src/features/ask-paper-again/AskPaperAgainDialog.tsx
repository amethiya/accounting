import { PORTAL_REASON_MAX } from '@books/shared';

import { useMarkPapers } from './useMarkPapers.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, FormDialog, toast } from '../../shared/ui/index.js';

export interface AskPaperAgainDialogProps {
  /** Null keeps it closed. */
  papers: readonly PaperItem[] | null;
  onClose: () => void;
  onDone?: (() => void) | undefined;
}

const REASONS = ['blurred', 'pages', 'wrongMonth', 'password'] as const;

/** Asks the customer to send papers again, with a reason they will see. Common reasons are one click. */
export function AskPaperAgainDialog({ papers, onClose, onDone }: AskPaperAgainDialogProps) {
  const { t } = useAppTranslation('portal');
  const mark = useMarkPapers();
  if (!papers) return null;

  return (
    <FormDialog
      onClose={onClose}
      title={t('again.title')}
      description={t('again.description', { count: papers.length })}
      submitLabel={t('again.submit')}
      initialValues={{ common: '', reason: '' }}
      derive={(patch) => (patch.common ? { reason: patch.common } : patch)}
      onSubmit={async (_, { values }) => {
        await mark.mutateAsync({ papers, mark: { status: 'resend', reason: values.reason.trim() } });
        toast({ tone: 'success', title: t('again.done', { count: papers.length }) });
        onDone?.();
        onClose();
      }}
      fields={[
        { name: 'common', type: 'custom', label: t('again.common'), render: ({ onChange, id }) => <CommonReasons id={id} onPick={onChange} /> },
        {
          name: 'reason',
          type: 'textarea',
          rows: 3,
          label: t('again.reasonLabel'),
          required: t('again.reasonMissing'),
          validation: { minLength: 3, maxLength: PORTAL_REASON_MAX, message: t('again.reasonMissing') },
        },
      ]}
    />
  );
}

function CommonReasons({ id, onPick }: { id: string | undefined; onPick: (reason: string) => void }) {
  const { t } = useAppTranslation('portal');
  return (
    <div id={id} role="group" aria-label={t('again.common')} className="flex flex-wrap gap-2">
      {REASONS.map((key) => (
        <Button key={key} type="button" size="sm" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-left" onClick={() => onPick(t(`again.reason.${key}`))}>
          {t(`again.reason.${key}`)}
        </Button>
      ))}
    </div>
  );
}
