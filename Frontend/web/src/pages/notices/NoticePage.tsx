import { noticeCloseBody, noticeOutcome, noticeReplyBody, noticeUpdateBody } from '@books/shared';
import type { NoticeCloseBody, NoticeReplyBody, NoticeUpdateBody } from '@books/shared';
import { ArrowLeft, MailWarning } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { NoticeFiles } from './NoticeFiles.js';
import { NoticeForm } from './NoticeForm.js';
import { NoticeChip } from '../../entities/notice/index.js';
import { closeNotice, getNotice, reopenNotice, replyToNotice, updateNotice } from '../../shared/api/notices.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useNoticesTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import {
  Alert,
  ApiErrorState,
  Button,
  Can,
  ConfirmDialog,
  DescriptionList,
  Drawer,
  PageContainer,
  PageHeader,
  Form,
  SectionCard,
  Skeleton,
  toast,
} from '../../shared/ui/index.js';

type Panel = 'edit' | 'reply' | 'close' | null;

/** `/notices/:id`: one notice, its papers, the reply and how it ended. */
export function NoticePage() {
  const { t } = useNoticesTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['notices', 'one', id], (signal) => getNotice(id, signal));
  const [panel, setPanel] = useState<Panel>(null);
  const [reopening, setReopening] = useState(false);
  const update = useModuleMutation((body: NoticeUpdateBody) => updateNotice(id, body));
  const reply = useModuleMutation((body: NoticeReplyBody) => replyToNotice(id, body));
  const end = useModuleMutation((body: NoticeCloseBody) => closeNotice(id, body));
  const reopen = useModuleMutation((version: number) => reopenNotice(id, version));
  const close = () => setPanel(null);
  const saved = () => {
    toast({ tone: 'success', title: t('common:record.saved') });
    close();
  };

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('notices:what')} />;
  const n = query.data;
  if (!n) return <Skeleton className="h-64 w-full" />;
  const closed = n.status === 'closed';

  return (
    <PageContainer width="wide">
      <Link to="/notices" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('notices:detail.back')}
      </Link>
      <PageHeader title={n.subject} description={`${t(`notices:tax.${n.tax}`)} · ${n.reference ?? n.code}`} icon={MailWarning} meta={<NoticeChip notice={n} />} />
      {n.status === 'open' ? <Alert tone="info" title={t('notices:detail.manual')} /> : null}
      <SectionCard
        title={t('notices:detail.about')}
        actions={
          <Can permission="gst.edit">
            <div className="flex flex-wrap gap-2">
              {closed ? (
                <Button variant="secondary" onClick={() => setReopening(true)}>
                  {t('notices:reopen.action')}
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setPanel('edit')}>
                    {t('notices:detail.edit')}
                  </Button>
                  <Button variant="secondary" onClick={() => setPanel('close')}>
                    {t('notices:close.action')}
                  </Button>
                </>
              )}
            </div>
          </Can>
        }
      >
        <DescriptionList
          items={[
            { label: t('notices:field.replyBy'), value: formatDate(n.replyBy) },
            {
              label: t('notices:field.receivedOn'),
              value: formatDate(n.receivedOn),
            },
            {
              label: t('notices:field.handler'),
              value: n.handler?.name ?? t('notices:nobody'),
            },
            {
              label: t('notices:field.demand'),
              value: n.demand === null ? '—' : formatMoney(n.demand),
            },
            { label: t('notices:field.section'), value: n.section ?? '—' },
            { label: t('notices:field.period'), value: n.period ?? '—' },
            { label: t('notices:field.code'), value: n.code },
            ...(n.notes
              ? [
                  {
                    label: t('notices:field.notes'),
                    value: <span className="whitespace-pre-wrap">{n.notes}</span>,
                  },
                ]
              : []),
            ...(n.outcome
              ? [
                  {
                    label: t('notices:field.outcome'),
                    value: t(`notices:outcome.${n.outcome}`),
                  },
                ]
              : []),
            ...(n.closedOn
              ? [
                  {
                    label: t('notices:field.closedOn'),
                    value: formatDate(n.closedOn),
                  },
                ]
              : []),
            ...(n.outcomeNote
              ? [
                  {
                    label: t('notices:field.outcomeNote'),
                    value: n.outcomeNote,
                  },
                ]
              : []),
          ]}
        />
      </SectionCard>
      <SectionCard
        title={t('notices:reply.title')}
        actions={
          closed ? null : (
            <Can permission="gst.edit">
              <Button variant={n.reply ? 'secondary' : 'primary'} onClick={() => setPanel('reply')}>
                {t(n.reply ? 'notices:reply.edit' : 'notices:reply.add')}
              </Button>
            </Can>
          )
        }
      >
        {n.reply ? (
          <div className="flex flex-col gap-4">
            <DescriptionList
              items={[
                {
                  label: t('notices:field.repliedOn'),
                  value: n.repliedOn ? formatDate(n.repliedOn) : '—',
                },
                {
                  label: t('notices:field.replyReference'),
                  value: n.replyReference ?? '—',
                },
              ]}
            />
            <p className="whitespace-pre-wrap text-sm text-text">{n.reply}</p>
          </div>
        ) : (
          <p className="text-sm text-text-muted">{t('notices:reply.none')}</p>
        )}
      </SectionCard>
      <NoticeFiles notice={n} />

      <Drawer open={panel === 'edit'} onOpenChange={(o) => (o ? undefined : close())} title={t('notices:detail.edit')} size="lg">
        <NoticeForm
          notice={n}
          schema={noticeUpdateBody}
          onCancel={close}
          onSubmit={async (body) => {
            await update.mutateAsync(body);
            saved();
          }}
        />
      </Drawer>
      <Drawer open={panel === 'reply'} onOpenChange={(o) => (o ? undefined : close())} title={t(n.reply ? 'notices:reply.edit' : 'notices:reply.add')}>
        <Form
          columns={1}
          schema={noticeReplyBody}
          initialValues={{
            repliedOn: n.repliedOn ?? todayIso(),
            reply: n.reply ?? '',
            replyReference: n.replyReference ?? '',
            version: n.version,
          }}
          onCancel={close}
          onSubmit={async (body) => {
            await reply.mutateAsync(body);
            saved();
          }}
          fields={[
            {
              name: 'repliedOn',
              label: t('notices:field.repliedOn'),
              type: 'date',
              required: true,
            },
            {
              name: 'reply',
              label: t('notices:field.reply'),
              type: 'textarea',
              required: true,
              validation: { maxLength: 10_000 },
            },
            {
              name: 'replyReference',
              label: t('notices:field.replyReference'),
              type: 'text',
              validation: { maxLength: 80 },
              hint: t('notices:hint.replyReference'),
            },
          ]}
        />
      </Drawer>
      <Drawer open={panel === 'close'} onOpenChange={(o) => (o ? undefined : close())} title={t('notices:close.title')}>
        <Form
          columns={1}
          schema={noticeCloseBody}
          initialValues={{
            outcome: 'no_demand' as string,
            closedOn: todayIso(),
            outcomeNote: '',
            version: n.version,
          }}
          submitLabel={t('notices:close.action')}
          onCancel={close}
          onSubmit={async (body) => {
            await end.mutateAsync(body);
            saved();
          }}
          fields={[
            {
              name: 'outcome',
              label: t('notices:field.outcome'),
              type: 'select',
              required: true,
              options: noticeOutcome.options.map((v) => ({
                value: v,
                label: t(`notices:outcome.${v}`),
              })),
            },
            {
              name: 'closedOn',
              label: t('notices:field.closedOn'),
              type: 'date',
              required: true,
            },
            {
              name: 'outcomeNote',
              label: t('notices:field.outcomeNote'),
              type: 'textarea',
              validation: { maxLength: 1000 },
            },
          ]}
        />
      </Drawer>
      <ConfirmDialog
        open={reopening}
        onOpenChange={setReopening}
        title={t('notices:reopen.title')}
        description={t('notices:reopen.body')}
        confirmLabel={t('notices:reopen.action')}
        pending={reopen.isPending}
        onConfirm={async () => {
          try {
            await reopen.mutateAsync(n.version);
            saved();
          } catch (e) {
            toast({ tone: 'danger', title: translateApiError(e) });
          }
          setReopening(false);
        }}
      />
    </PageContainer>
  );
}
