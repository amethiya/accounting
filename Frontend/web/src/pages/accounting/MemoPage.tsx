import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { MEMO_TONE } from './MemosPage.js';
import { cancelMemo, convertMemo, getMemo } from '../../shared/api/memos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { enumLabel, translateApiError, useAccountingTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  ApiErrorState,
  Button,
  Can,
  StatusChip,
  ConfirmDialog,
  DescriptionList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  PageHeader,
  SectionCard,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  toast,
} from '../../shared/ui/index.js';

/** `/accounting/memos/:id` (T-6504): one memo entry; put it in the books, change it or cancel it. */
export function MemoPage() {
  const { t } = useAccountingTranslation();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const query = useModuleQuery(['accounting', 'memos', 'one', id], (signal) => getMemo(id, signal));
  const [asking, setAsking] = useState<'convert' | 'cancel' | null>(null);
  const [date, setDate] = useState(todayIso());
  const convert = useModuleMutation((version: number) => convertMemo(id, { version, date }));
  const cancel = useModuleMutation((version: number) => cancelMemo(id, version));

  async function putInBooks(version: number) {
    try {
      const done = await convert.mutateAsync(version);
      setAsking(null);
      if (done.voucher) void navigate(`/accounting/vouchers/${done.voucher.id}/edit`);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  }

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('accounting:memo.what')} />;
  const memo = query.data;
  if (!memo) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="flex flex-col gap-4">
      <Link to="/accounting/memos" className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('accounting:memo.back')}
      </Link>
      <PageHeader
        title={memo.code}
        description={enumLabel(t, 'voucherType', memo.type)}
        meta={<StatusChip tone={MEMO_TONE[memo.status]}>{t(`accounting:memo.status.${memo.status}`)}</StatusChip>}
        actions={
          memo.status === 'open' ? (
            <div className="flex flex-wrap gap-2">
              <Can permission="accounting.edit">
                <Button type="button" variant="outline" onClick={() => setAsking('cancel')}>
                  {t('accounting:memo.cancel')}
                </Button>
                <Button asChild variant="secondary">
                  <Link to={`/accounting/memos/${memo.id}/edit`}>{t('accounting:memo.edit')}</Link>
                </Button>
              </Can>
              <Can permission="accounting.create">
                <Button type="button" onClick={() => setAsking('convert')}>
                  {t('accounting:memo.convert')}
                </Button>
              </Can>
            </div>
          ) : null
        }
      />
      <SectionCard title={t('accounting:memo.details')}>
        <DescriptionList
          items={[
            { label: t('accounting:memo.field.date'), value: formatDate(memo.date) },
            { label: t('accounting:memo.field.amount'), value: formatMoney(memo.amount) },
            { label: t('accounting:memo.field.remindOn'), value: memo.remindOn ? formatDate(memo.remindOn) : '—' },
            { label: t('accounting:memo.field.reference'), value: memo.reference ?? '—' },
            { label: t('accounting:memo.field.narration'), value: memo.narration ?? '—' },
            ...(memo.voucher
              ? [
                  {
                    label: t('accounting:memo.field.voucher'),
                    value: (
                      <Link className="text-primary underline underline-offset-2" to={`/accounting/vouchers/${memo.voucher.id}`}>
                        {memo.voucher.number ?? t('accounting:memo.draftVoucher')}
                      </Link>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </SectionCard>
      <Table density="compact">
        <TableHeader>
          <tr>
            <TableColumn>{t('accounting:memo.field.ledger')}</TableColumn>
            <TableColumn align="right">{t('accounting:memo.field.debit')}</TableColumn>
            <TableColumn align="right">{t('accounting:memo.field.credit')}</TableColumn>
            <TableColumn>{t('accounting:memo.field.narration')}</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {memo.lines.map((l) => (
            <TableRow key={l.lineNo}>
              <TableCell>{l.ledger.name}</TableCell>
              <TableCell kind="money">{Number(l.debit) > 0 ? formatMoney(l.debit) : ''}</TableCell>
              <TableCell kind="money">{Number(l.credit) > 0 ? formatMoney(l.credit) : ''}</TableCell>
              <TableCell>{l.narration ?? ''}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={asking === 'convert'} onOpenChange={(open) => setAsking(open ? 'convert' : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('accounting:memo.convertTitle')}</DialogTitle>
            <DialogDescription>{t('accounting:memo.convertBody')}</DialogDescription>
          </DialogHeader>
          <FormField label={t('accounting:memo.convertDate')} id="memo-convert-date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setAsking(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={convert.isPending} disabled={!date} onClick={() => void putInBooks(memo.version)}>
              {t('accounting:memo.convert')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={asking === 'cancel'}
        onOpenChange={(open) => setAsking(open ? 'cancel' : null)}
        tone="danger"
        title={t('accounting:memo.cancelTitle')}
        description={t('accounting:memo.cancelBody')}
        confirmLabel={t('accounting:memo.cancel')}
        onConfirm={async () => {
          try {
            await cancel.mutateAsync(memo.version);
            setAsking(null);
          } catch (error) {
            toast({ tone: 'danger', title: translateApiError(error) });
          }
        }}
      />
    </div>
  );
}
