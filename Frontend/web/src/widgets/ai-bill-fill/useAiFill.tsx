import type { AiBill } from '@books/shared';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { AiFillPanel } from './AiFillPanel.js';
import { useAiRun } from '../../entities/ai/index.js';
import { decideAiRun } from '../../shared/api/ai.js';

interface Filled<S> {
  runId: string;
  bill: AiBill;
  suggestion: S;
}

export interface AiFill<S> {
  /** Goes above the entry form. Nothing while AI is off. */
  panel: ReactNode;
  /** Give the entry form this key, so that it starts again with the new values. */
  key: string;
  suggestion: S | undefined;
  /** Call it when the person saved the bill. */
  accept: () => void;
}

/**
 * Fills a new bill from a paper or a sentence (M57). The answer only becomes the starting values of the normal form, where
 * the person checks and saves it. `toSuggestion` turns the answer into that form's values.
 */
export function useAiFill<S>(as: AiBill['as'], toSuggestion: (bill: AiBill) => Promise<S>): AiFill<S> {
  const paper = useAiRun('bill_read');
  const words = useAiRun('sale_words');
  const [filled, setFilled] = useState<Filled<S> | null>(null);
  const [failed, setFailed] = useState(false);
  /** Every answer already put in the form, so that an older one never comes back over a newer one. */
  const seen = useRef(new Set<string>());

  const last = words.run?.state === 'done' && !seen.current.has(words.run.id) ? words.run : paper.run?.state === 'done' && !seen.current.has(paper.run.id) ? paper.run : null;
  useEffect(() => {
    if (!last?.result) return;
    const { id, result } = last;
    seen.current.add(id);
    setFailed(false);
    toSuggestion(result).then(
      (suggestion) => setFilled({ runId: id, bill: result, suggestion }),
      () => setFailed(true),
    );
  }, [last, toSuggestion]);

  return {
    panel: <AiFillPanel as={as} paper={paper} words={words} bill={filled?.bill ?? null} failed={failed} />,
    key: filled?.runId ?? 'empty',
    suggestion: filled?.suggestion,
    accept: () => {
      if (filled) void decideAiRun(filled.runId, 'accepted').catch(() => undefined);
    },
  };
}
