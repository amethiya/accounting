import type { MemoBody, MemoDetail } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { isManualType } from '../../entities/voucher/index.js';
import type { JournalPrefill } from '../../entities/voucher/index.js';
import { createMemo, getMemo, updateMemo } from '../../shared/api/memos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useAccountingTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, FormField, Input, PageHeader, Skeleton, toast } from '../../shared/ui/index.js';
import { VoucherEntry } from '../../widgets/voucher-entry/index.js';

const prefillOf = (memo: MemoDetail): JournalPrefill => ({
  date: memo.date,
  narration: memo.narration ?? '',
  reference: memo.reference ?? '',
  referenceDate: memo.referenceDate ?? '',
  lines: memo.lines.map((l) => ({ ledger: l.ledger, debit: l.debit, credit: l.credit, narration: l.narration ?? '', costCentreId: l.costCentreId ?? '' })),
});

/** `/accounting/memos/new` and `/accounting/memos/:id/edit` (T-6504): the voucher form, saved as a memo. */
export function MemoEntryPage() {
  const { t } = useAccountingTranslation();
  const { id } = useParams();
  const query = useModuleQuery(['accounting', 'memos', 'one', id ?? ''], (signal) => getMemo(id ?? '', signal), Boolean(id));
  if (id && query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:memo.what')} />;
  // The last answer is kept while another loads, so it must be this one.
  if (id && query.data?.id !== id) return <Skeleton className="h-64 w-full" />;
  return <MemoForm memo={query.data} />;
}

function MemoForm({ memo }: { memo?: MemoDetail | undefined }) {
  const { t } = useAccountingTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const requested = memo?.type ?? search.get('type');
  const type = isManualType(requested) ? requested : 'journal';
  const [remindOn, setRemindOn] = useState(memo?.remindOn ?? '');
  const save = useModuleMutation((body: MemoBody) => (memo ? updateMemo(memo.id, { ...body, version: memo.version }) : createMemo(body)));
  const savedId = useRef('');
  const back = memo ? `/accounting/memos/${memo.id}` : '/accounting/memos';

  return (
    <div className="flex flex-col gap-4">
      <Link to={back} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('accounting:memo.back')}
      </Link>
      <PageHeader title={memo ? t('accounting:memo.editTitle', { code: memo.code }) : t('accounting:memo.new')} description={t('accounting:memo.about')} />
      <div className="max-w-xs">
        <FormField label={t('accounting:memo.field.remindOn')} id="memo-remind-on" hint={t('accounting:memo.remindHint')}>
          <Input type="date" value={remindOn} onChange={(e) => setRemindOn(e.target.value)} />
        </FormField>
      </div>
      <VoucherEntry
        mode="create"
        type={type}
        prefill={memo ? prefillOf(memo) : undefined}
        onTypeChange={(next) => setSearch({ type: next }, { replace: true })}
        onDone={() => undefined}
        onCancel={() => void navigate(back)}
        onSaveMemo={async (body) => {
          const saved = await save.mutateAsync({ ...body, type, remindOn: remindOn || null });
          toast({ tone: 'success', title: t('accounting:memo.saved', { code: saved.code }) });
          savedId.current = saved.id;
        }}
        onSaved={() => void navigate(`/accounting/memos/${savedId.current}`)}
      />
    </div>
  );
}
