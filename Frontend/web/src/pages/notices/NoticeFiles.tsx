import { noticeFileKind } from '@books/shared';
import type { NoticeDetail, NoticeFileKind, NoticeFileView } from '@books/shared';
import { useState } from 'react';

import { FilesPicker } from '../../features/add-files/index.js';
import { addNoticeFiles, fetchNoticeFile, removeNoticeFile } from '../../shared/api/notices.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useNoticesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { openInNewTab } from '../../shared/lib/download.js';
import { splitFileSize } from '../../shared/lib/file-size.js';
import { Button, Can, ConfirmDialog, Drawer, Form, PlainTable, SectionCard, col, toast } from '../../shared/ui/index.js';

function AddPapers({ noticeId, onDone }: { noticeId: string; onDone: () => void }) {
  const { t } = useNoticesTranslation();
  const add = useModuleMutation(({ kind, files }: { kind: NoticeFileKind; files: File[] }) => addNoticeFiles(noticeId, kind, files));
  return (
    <Form
      columns={1}
      initialValues={{ kind: 'notice' as NoticeFileKind, files: [] as File[] }}
      submitLabel={t('notices:files.add')}
      onCancel={onDone}
      onSubmit={async (_, { values }) => {
        await add.mutateAsync(values);
        toast({ tone: 'success', title: t('common:record.saved') });
        onDone();
      }}
      fields={[
        { name: 'kind', type: 'select', label: t('notices:files.kind'), options: noticeFileKind.options.map((v) => ({ value: v, label: t(`notices:files.kinds.${v}`) })) },
        { name: 'files', type: 'custom', label: t('files:add.chosen'), required: true, render: ({ value, onChange }) => <FilesPicker value={value as File[]} onChange={onChange} /> },
      ]}
    />
  );
}

/** The notice's own papers: the notice, the reply that was sent, and what went with it. */
export function NoticeFiles({ notice }: { notice: NoticeDetail }) {
  const { t } = useNoticesTranslation();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<NoticeFileView | null>(null);
  const remove = useModuleMutation((fileId: string) => removeNoticeFile(notice.id, fileId));
  const open = (file: NoticeFileView) =>
    openInNewTab(() => fetchNoticeFile(notice.id, file.id), file.fileName).catch((e: unknown) => toast({ tone: 'danger', title: translateApiError(e) }));

  return (
    <SectionCard
      title={t('notices:files.title')}
      actions={
        <Can permission="gst.edit">
          <Button variant="secondary" onClick={() => setAdding(true)}>
            {t('notices:files.add')}
          </Button>
        </Can>
      }
    >
      <PlainTable<NoticeFileView>
        tableId="notices.files"
        rows={notice.files}
        emptyTitle={t('notices:files.none')}
        columns={[
          col(
            'name',
            t('notices:files.name'),
            (f) => {
              const size = splitFileSize(f.sizeBytes);
              return (
                <div className="flex flex-col items-start">
                  <button
                    type="button"
                    className="text-left font-medium text-primary hover:underline"
                    aria-label={t('notices:files.open', { name: f.fileName })}
                    onClick={() => void open(f)}
                  >
                    {f.fileName}
                  </button>
                  <span className="text-sm text-text-muted">{t(`files:size.${size.unit}`, { value: size.value })}</span>
                </div>
              );
            },
            { mobile: 'title' },
          ),
          col('kind', t('notices:files.kind'), (f) => t(`notices:files.kinds.${f.kind}`), { mobile: 'subtitle' }),
          col('by', t('notices:files.by'), (f) => f.uploadedBy),
          col('on', t('notices:files.on'), (f) => formatDate(f.createdAt), {
            kind: 'date',
          }),
          col('action', t('notices:files.remove'), (f) => (
            <Can permission="gst.edit">
              <Button size="sm" variant="secondary" onClick={() => setRemoving(f)}>
                {t('notices:files.remove')}
              </Button>
            </Can>
          )),
        ]}
      />
      <Drawer open={adding} onOpenChange={setAdding} title={t('notices:files.add')} description={notice.subject}>
        <AddPapers noticeId={notice.id} onDone={() => setAdding(false)} />
      </Drawer>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => (o ? undefined : setRemoving(null))}
        title={t('notices:files.removeTitle')}
        description={removing ? t('notices:files.removeBody', { name: removing.fileName }) : undefined}
        confirmLabel={t('notices:files.remove')}
        tone="danger"
        pending={remove.isPending}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove.mutateAsync(removing.id);
            toast({ tone: 'success', title: t('common:record.saved') });
          } catch (e) {
            toast({ tone: 'danger', title: translateApiError(e) });
          }
          setRemoving(null);
        }}
      />
    </SectionCard>
  );
}
