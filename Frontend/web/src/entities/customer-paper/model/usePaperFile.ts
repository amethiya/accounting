import { useEffect, useState } from 'react';

import type { PaperItem } from './papers.js';
import { fetchPaper } from '../../../shared/api/customerPortal.js';

export type PaperFile = { state: 'loading' } | { state: 'ready'; url: string } | { state: 'failed'; error: unknown };

/** The paper's bytes as an address an `<img>` or `<iframe>` can show. Freed when another paper is opened or the view closes. */
export function usePaperFile(paper: Pick<PaperItem, 'id' | 'company'> | null): PaperFile {
  const [file, setFile] = useState<PaperFile>({ state: 'loading' });
  const id = paper?.id;
  const companyId = paper?.company.id;
  useEffect(() => {
    setFile({ state: 'loading' });
    if (id === undefined || companyId === undefined) return;
    const abort = new AbortController();
    let url: string | null = null;
    fetchPaper(companyId, id, { inline: true, signal: abort.signal })
      .then(({ blob }) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setFile({ state: 'ready', url });
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) setFile({ state: 'failed', error });
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, companyId]);
  return file;
}
