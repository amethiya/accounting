import type { AiBankLine, AiBankLines } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { AiState, useAiRun } from '../../entities/ai/index.js';
import { applyAiBankLines, askBankLines } from '../../shared/api/ai.js';
import { useInvalidateStatement } from '../../shared/hooks/useInvalidateStatement.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, toast } from '../../shared/ui/index.js';
import { AiButton } from '../ask-ai/index.js';

/** AI help says who the open bank lines are (M57). Nothing is placed until the person ticks and presses the button, and nothing is posted. */
export function SortBankLines() {
  const { t } = useAppTranslation('ai');
  const [open, setOpen] = useState(false);
  const run = useAiRun('bank_lines');
  return (
    <>
      <AiButton
        loading={run.waiting}
        onAsk={() => {
          setOpen(true);
          run.ask(askBankLines);
        }}
      >
        {t('bank.open')}
      </AiButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl grid-cols-[minmax(0,1fr)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('bank.title')}</DialogTitle>
            <DialogDescription>{t('bank.description')}</DialogDescription>
          </DialogHeader>
          <AiState state={run} waitingText={t('bank.waiting')} />
          {run.run && run.result ? <Suggestions key={run.run.id} runId={run.run.id} result={run.result} onDismiss={() => run.decide('dismissed')} onClose={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Suggestions({ runId, result, onDismiss, onClose }: { runId: string; result: AiBankLines; onDismiss: () => void; onClose: () => void }) {
  const { t } = useAppTranslation('ai');
  const invalidate = useInvalidateStatement();
  const placeable = useMemo(() => result.lines.filter((l) => l.to !== null), [result]);
  const unknown = result.lines.length - placeable.length;
  // Only what the AI is sure of starts ticked.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(placeable.filter((l) => l.sure).map((l) => l.txnId)));
  const apply = useMutation({
    mutationFn: () => applyAiBankLines(runId, [...ticked]),
    onSuccess: (placed) => {
      void invalidate();
      toast({ tone: placed > 0 ? 'success' : 'info', title: t('bank.placed', { count: placed }), ...(placed < ticked.size ? { description: t('bank.changed') } : {}) });
      onClose();
    },
  });
  const toggle = (id: string) =>
    setTicked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      {placeable.length === 0 ? (
        <Alert tone="info" title={t('bank.none')} />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {placeable.map((line) => (
            <Line key={line.txnId} line={line} ticked={ticked.has(line.txnId)} onToggle={() => toggle(line.txnId)} />
          ))}
        </ul>
      )}
      {unknown > 0 ? <p className="text-sm text-text-muted">{t('bank.unknown', { count: unknown })}</p> : null}
      {result.left > 0 ? <p className="text-sm text-text-muted">{t('bank.left', { count: result.left })}</p> : null}
      {apply.error ? <Alert tone="danger" title={translateApiError(apply.error)} /> : null}
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          disabled={apply.isPending}
          onClick={() => {
            onDismiss();
            onClose();
          }}
        >
          {t('bank.close')}
        </Button>
        {placeable.length > 0 ? (
          <Button type="button" disabled={ticked.size === 0} loading={apply.isPending} onClick={() => apply.mutate()}>
            {t('bank.place', { count: ticked.size })}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}

function Line({ line, ticked, onToggle }: { line: AiBankLine; ticked: boolean; onToggle: () => void }) {
  const { t } = useAppTranslation('ai');
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm">
        <Checkbox checked={ticked} onChange={onToggle} className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-text">
            {line.to?.name} {line.sure ? null : <span className="font-normal text-warning">({t('bank.unsure')})</span>}
          </span>
          <span className="block break-words text-text-muted">
            {formatDate(line.date)} · {line.narration}
          </span>
        </span>
        <span className={`shrink-0 tabular-nums ${line.credit ? 'text-success' : 'text-text'}`}>
          {t(line.credit ? 'bank.in' : 'bank.out', { amount: formatMoney(line.credit ?? line.debit ?? '0') })}
        </span>
      </label>
    </li>
  );
}
