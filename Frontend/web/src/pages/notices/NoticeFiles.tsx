import { noticeFileKind } from '@books/shared';
import type { NoticeDetail, NoticeFileKind, NoticeFileView } from '@books/shared';
import { useState } from 'react';

import { FilePicker } from '../../features/add-files/index.js';
import { addNoticeFiles, fetchNoticeFile, removeNoticeFile } from '../../shared/api/notices.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { translateApiError, useNoticesTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { openInNewTab } from '../../shared/lib/download.js';
import { splitFileSize } from '../../shared/lib/file-size.js';
import { Alert, Button, Can, ConfirmDialog, Drawer, FormField, PlainTable, SectionCard, Select, col, toast } from '../../shared/ui/index.js';

function AddPapers({ noticeId, onDone }: { noticeId: string; onDone: () => void }) {
  const { t } = useNoticesTranslation();
  const [kind, setKind] = useState<NoticeFileKind>('notice');
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useModuleMutation(() => addNoticeFiles(noticeId, kind, files));
  return (
    <div className="flex flex-col gap-4">
      {problem ? <Alert tone="danger" title={problem} /> : null}
      <FormField label={t('notices:files.kind')}>
        <Select
          options={noticeFileKind.options.map((v) => ({
            value: v,
            label: t(`notices:files.kinds.${v}`),
          }))}
          value={kind}
          onValueChange={(v) => setKind(v as NoticeFileKind)}
        />
      </FormField>
      <FilePicker files={files} onChange={setFiles} onProblem={setProblem} disabled={add.isPending} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone} disabled={add.isPending}>
          {t('common:actions.cancel')}
        </Button>
        <Button
          disabled={files.length === 0}
          loading={add.isPending}
          onClick={() =>
            add.mutate(undefined, {
              onSuccess: () => {
                toast({ tone: 'success', title: t('common:record.saved') });
                onDone();
              },
              onError: (e) => setProblem(translateApiError(e)),
            })
          }
        >
          {t('notices:files.add')}
        </Button>
      </div>
    </div>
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
