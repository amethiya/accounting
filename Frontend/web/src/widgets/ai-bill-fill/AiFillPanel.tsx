import { AI_WORDS_MAX } from '@books/shared';
import type { AiBill } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { AiState, useAiStatus } from '../../entities/ai/index.js';
import type { useAiRun } from '../../entities/ai/index.js';
import { useInvalidatePapers, usePapersCompanyId, usualPeriod } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { AiButton } from '../../features/ask-ai/index.js';
import { usePaperBesideStore } from '../../features/paper-beside/index.js';
import { askBillRead, askSaleWords } from '../../shared/api/ai.js';
import { sendPapers } from '../../shared/api/customerPortal.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { Alert, Label, SectionCard, Textarea, toast } from '../../shared/ui/index.js';

const READABLE = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const PAPER_KIND = { purchase: 'purchase_bill', sale: 'sales_bill' } as const;
const SHORTEST = 5;

export interface AiFillPanelProps {
  as: AiBill['as'];
  paper: ReturnType<typeof useAiRun<'bill_read'>>;
  words: ReturnType<typeof useAiRun<'sale_words'>>;
  /** What the form below was filled in with. */
  bill: AiBill | null;
  failed: boolean;
}

export function AiFillPanel({ as, paper, words, bill, failed }: AiFillPanelProps) {
  const { t } = useAppTranslation('ai');
  const { shown } = useAiStatus();
  const canRead = usePermission('portal.view');
  const canSend = usePermission('portal.create');
  const beside = usePaperBesideStore((s) => s.paper);
  const showBeside = usePaperBesideStore((s) => s.show);
  const companyId = usePapersCompanyId();
  const companyName = useSessionStore((s) => s.via?.name ?? '');
  const invalidate = useInvalidatePapers();
  const file = useRef<HTMLInputElement>(null);
  const wordsId = useId();
  const [text, setText] = useState('');

  /** The file is kept with the customer's papers, and stays open beside the form to compare. */
  const send = useMutation({
    mutationFn: (chosen: File) => sendPapers(companyId, { kind: PAPER_KIND[as], period: usualPeriod() }, [chosen]),
    onSuccess: ({ files: [sent] }) => {
      void invalidate();
      if (!sent) {
        toast({ tone: 'info', title: t('fill.sentBefore') });
        return;
      }
      const item: PaperItem = { ...sent, company: { id: companyId, name: companyName } };
      showBeside(item);
      paper.ask(() => askBillRead(sent.id));
    },
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });

  if (!shown || (as === 'purchase' && !canRead)) return null;
  const readable = canRead && beside !== null && beside.kind === PAPER_KIND[as] && READABLE.includes(beside.contentType);
  const busy = send.isPending || paper.waiting || words.waiting;
  return (
    <SectionCard title={t('fill.title')} description={t(as === 'sale' ? 'fill.saleHint' : 'fill.purchaseHint')}>
      <div className="flex flex-col gap-4">
        {as === 'sale' ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={wordsId}>{t('fill.words')}</Label>
            <Textarea id={wordsId} rows={2} value={text} maxLength={AI_WORDS_MAX} placeholder={t('fill.wordsExample')} aria-describedby={`${wordsId}-hint`} onChange={(e) => setText(e.target.value)} />
            <p id={`${wordsId}-hint`} className="text-sm text-text-muted">
              {t('fill.speak')}
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {as === 'sale' ? (
            <AiButton variant="primary" disabled={busy || text.trim().length < SHORTEST} loading={words.waiting} onAsk={() => words.ask(() => askSaleWords(text.trim()))}>
              {t('fill.fromWords')}
            </AiButton>
          ) : null}
          {readable ? (
            <AiButton variant={as === 'purchase' ? 'primary' : 'secondary'} disabled={busy} loading={paper.waiting} onAsk={() => paper.ask(() => askBillRead(beside.id))}>
              {t('fill.fromBeside')}
            </AiButton>
          ) : null}
          {canRead && canSend ? (
            <>
              <input
                ref={file}
                type="file"
                accept={READABLE.join(',')}
                className="sr-only"
                tabIndex={-1}
                aria-label={t('fill.fromFile')}
                data-testid="ai-bill-file"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = '';
                  if (chosen) send.mutate(chosen);
                }}
              />
              <AiButton variant={as === 'purchase' && !readable ? 'primary' : 'secondary'} disabled={busy} loading={send.isPending} onAsk={() => file.current?.click()}>
                {t('fill.fromFile')}
              </AiButton>
            </>
          ) : null}
        </div>
        <AiState state={paper.waiting || paper.problem || paper.failure ? paper : words} waitingText={paper.waiting ? t('fill.reading') : undefined} />
        {failed ? <Alert tone="warning" title={t('fill.failed')} /> : null}
        {bill && !busy ? <Filled bill={bill} /> : null}
      </div>
    </SectionCard>
  );
}

/** What to look at twice, in the words of the paper. */
function Filled({ bill }: { bill: AiBill }) {
  const { t } = useAppTranslation('ai');
  const look = bill.check.map((what) => (what === 'party' && bill.partyName ? t(`fill.check.partyNamed_${bill.as}`, { name: bill.partyName, gstin: bill.partyGstin || t('fill.noGstin') }) : t(`fill.check.${what}`)));
  return (
    <Alert
      tone={look.length > 0 ? 'warning' : 'info'}
      title={t('fill.done')}
      description={
        look.length > 0 ? (
          <ul className="list-disc pl-5">
            {look.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          t('fill.doneHint')
        )
      }
    />
  );
}
