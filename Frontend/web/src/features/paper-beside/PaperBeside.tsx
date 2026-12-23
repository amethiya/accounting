import { CheckCheck, ExternalLink, X } from 'lucide-react';
import { useEffect } from 'react';

import { usePaperBesideStore } from './model.js';
import { PaperPreview, usePaperFile, usePapersCompanyId } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Button, toast } from '../../shared/ui/index.js';
import { useMarkPapers } from '../ask-paper-again/index.js';

/** The customer's paper on the right of the page, so a bill can be read and typed in at the same time. It closes when another company is opened. */
export function PaperBeside() {
  const paper = usePaperBesideStore((s) => s.paper);
  const close = usePaperBesideStore((s) => s.close);
  const companyId = usePapersCompanyId();
  const elsewhere = paper !== null && companyId !== paper.company.id;
  useEffect(() => {
    if (elsewhere) close();
  }, [elsewhere, close]);
  if (!paper || elsewhere) return null;
  return <Panel paper={paper} close={close} />;
}

function Panel({ paper, close }: { paper: PaperItem; close: () => void }) {
  const { t } = useAppTranslation(['portal', 'common']);
  const file = usePaperFile(paper);
  const mark = useMarkPapers();
  async function done() {
    try {
      await mark.mutateAsync({ papers: [paper], mark: { status: 'done' } });
      toast({ tone: 'success', title: t('portal:mark.done', { count: 1 }) });
      close();
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }
  return (
    <aside aria-label={t('portal:beside.title')} className="hidden w-[24rem] shrink-0 flex-col gap-3 border-l border-border bg-surface p-4 lg:flex xl:w-[27rem] 2xl:w-[36rem]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-text" title={paper.fileName}>
            {paper.fileName}
          </h2>
          <p className="text-xs text-text-muted">{t('portal:beside.hint')}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t('portal:beside.close')} onClick={close}>
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      {paper.note ? <p className="text-sm text-text">{t('portal:viewer.note', { note: paper.note })}</p> : null}
      <PaperPreview paper={paper} file={file} className="min-h-0 flex-1" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" loading={mark.isPending} onClick={() => void done()}>
          <CheckCheck aria-hidden="true" className="h-4 w-4" />
          {t('portal:mark.asDone')}
        </Button>
        {file.state === 'ready' ? (
          <Button asChild variant="outline">
            <a href={file.url} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {t('portal:viewer.newTab')}
            </a>
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
