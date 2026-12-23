import { CheckCheck, ChevronLeft, ChevronRight, Download, ExternalLink, Keyboard, RotateCcw, Trash2, Undo2, Wand2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { PaperPreview, PaperStatusChip, usePaperFile, usesOf } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDateTime, formatMonth } from '../../shared/lib/dates.js';
import { Alert, Button, DescriptionList, Drawer } from '../../shared/ui/index.js';

export interface PaperViewerProps {
  paper: PaperItem | null;
  side: 'customer' | 'accountant';
  canMark: boolean;
  busy: boolean;
  onClose: () => void;
  onStep: (by: 1 | -1) => void;
  hasPrevious: boolean;
  hasNext: boolean;
  onDone: (paper: PaperItem) => void;
  onAgain: (paper: PaperItem) => void;
  onReopen: (paper: PaperItem) => void;
  onUse: (paper: PaperItem) => void;
  onEnter: ((paper: PaperItem) => void) | undefined;
  onOpenUsed: (paper: PaperItem) => void;
  onDownload: (paper: PaperItem) => void;
  onRemove: (paper: PaperItem) => void;
}

/** One paper large on screen with everything that can be done to it. The arrows walk through the list, so a pile is cleared without closing it. */
export function PaperViewer(props: PaperViewerProps) {
  const { paper, onClose } = props;
  return paper ? <Open {...props} paper={paper} key="viewer" /> : <Drawer open={false} onOpenChange={onClose} title="" />;
}

function Open({ paper, side, canMark, busy, onClose, onStep, hasPrevious, hasNext, onDone, onAgain, onReopen, onUse, onEnter, onOpenUsed, onDownload, onRemove }: PaperViewerProps & { paper: PaperItem }) {
  const { t, i18n } = useAppTranslation(['portal', 'common']);
  const file = usePaperFile(paper);
  const use = canMark ? usesOf(paper) : null;
  const waiting = paper.status !== 'done';

  const actions: ReactNode = (
    <div className="flex flex-col gap-2">
      {use ? (
        <Button type="button" disabled={busy} onClick={() => onUse(paper)}>
          <Wand2 aria-hidden="true" className="h-4 w-4" />
          {t(`portal:use.${use}`)}
        </Button>
      ) : null}
      {canMark && waiting && onEnter && paper.used === null ? (
        <Button type="button" variant={use ? 'outline' : 'primary'} disabled={busy} onClick={() => onEnter(paper)}>
          <Keyboard aria-hidden="true" className="h-4 w-4" />
          {t('portal:use.enter')}
        </Button>
      ) : null}
      {canMark && waiting ? (
        <Button type="button" variant="outline" disabled={busy} onClick={() => onDone(paper)}>
          <CheckCheck aria-hidden="true" className="h-4 w-4" />
          {t('portal:mark.asDone')}
        </Button>
      ) : null}
      {canMark && paper.status === 'new' ? (
        <Button type="button" variant="outline" disabled={busy} onClick={() => onAgain(paper)}>
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          {t('portal:mark.again')}
        </Button>
      ) : null}
      {canMark && !waiting && paper.used === null ? (
        <Button type="button" variant="outline" disabled={busy} onClick={() => onReopen(paper)}>
          <Undo2 aria-hidden="true" className="h-4 w-4" />
          {t('portal:mark.reopen')}
        </Button>
      ) : null}
      {canMark && paper.used ? (
        <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenUsed(paper)}>
          {t(`portal:used.${paper.used.as}`)}
        </Button>
      ) : null}
      <Button type="button" variant="ghost" onClick={() => onDownload(paper)}>
        <Download aria-hidden="true" className="h-4 w-4" />
        {t('portal:viewer.download')}
      </Button>
      {file.state === 'ready' && /^(image\/|application\/pdf)/.test(paper.contentType) ? (
        <Button asChild variant="ghost">
          <a href={file.url} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden="true" className="h-4 w-4" />
            {t('portal:viewer.newTab')}
          </a>
        </Button>
      ) : null}
      {paper.canRemove ? (
        <Button type="button" variant="ghost" className="text-danger" disabled={busy} onClick={() => onRemove(paper)}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          {t('portal:remove.open')}
        </Button>
      ) : null}
    </div>
  );

  return (
    <Drawer
      open
      size="xl"
      onOpenChange={(next) => !next && onClose()}
      title={<span className="break-all">{paper.fileName}</span>}
      description={side === 'accountant' ? paper.company.name : t(`portal:kind.${paper.kind}`)}
      footer={
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" size="sm" disabled={!hasPrevious} onClick={() => onStep(-1)}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            {t('portal:viewer.previous')}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!hasNext} onClick={() => onStep(1)}>
            {t('portal:viewer.next')}
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      }
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem]">
        <PaperPreview paper={paper} file={file} className="h-[55dvh]" />
        <div className="flex flex-col gap-4">
          <div>
            <PaperStatusChip status={paper.status} side={side} />
          </div>
          {paper.status === 'resend' && paper.statusReason ? <Alert tone="warning" title={t('portal:viewer.reason', { reason: paper.statusReason })} /> : null}
          <DescriptionList className="md:grid-cols-1"
           
            items={[
              { label: t('portal:column.kind'), value: t(`portal:kind.${paper.kind}`) },
              { label: t('portal:column.month'), value: formatMonth(paper.period, i18n.language) },
              { label: t('portal:column.sent'), value: formatDateTime(paper.createdAt) },
              { label: t('portal:column.sentBy'), value: paper.uploadedBy.name },
              ...(paper.note ? [{ label: t('portal:column.note'), value: paper.note }] : []),
            ]}
          />
          {actions}
        </div>
      </div>
    </Drawer>
  );
}
