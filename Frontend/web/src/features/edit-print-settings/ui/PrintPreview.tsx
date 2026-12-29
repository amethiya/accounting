import type { PaperSize, PrintPreviewBody } from '@books/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Maximize2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { previewPrint, settingsKeys } from '../../../shared/api/settings.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, CardSkeleton, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, SectionCard, cn } from '../../../shared/ui/index.js';

/** The page in CSS pixels at 96 dpi, as the server draws it on screen. */
const PAGE = { a4: { width: 794, height: 1123 }, a5: { width: 559, height: 794 } } as const satisfies Record<PaperSize, { width: number; height: number }>;

/** The drawn page, shrunk to the width it is given. It holds no script and cannot reach the app. */
function PageFrame({ html, size, title }: { html: string; size: PaperSize; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const page = PAGE[size];
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = width > 0 ? width / page.width : 1;
  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-md border border-border" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
      <iframe title={title} sandbox="" srcDoc={html} className="absolute left-0 top-0 origin-top-left" style={{ width: page.width, height: page.height, transform: `scale(${scale})` }} />
    </div>
  );
}

/** What an invoice looks like with the choices on screen, before they are saved. `null` keeps the last good page. */
export function PrintPreview({ body }: { body: PrintPreviewBody | null }) {
  const { t } = useSettingsTranslation();
  const companyKey = useCompanyKey();
  const [large, setLarge] = useState(false);
  const wanted = useDebouncedValue(body, 350);
  const query = useQuery({
    queryKey: settingsKeys.printPreview(companyKey, wanted ?? {}),
    queryFn: ({ signal }) => previewPrint(wanted as PrintPreviewBody, signal),
    enabled: wanted !== null && companyKey !== '',
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const page = query.data;
  return (
    <SectionCard
      className="xl:sticky xl:top-20"
      title={t('settings:print.preview.title')}
      description={t('settings:print.preview.body')}
      actions={
        page ? (
          <Button type="button" variant="ghost" size="icon" aria-label={t('settings:print.preview.larger')} onClick={() => setLarge(true)}>
            <Maximize2 aria-hidden="true" className="h-4 w-4" />
          </Button>
        ) : undefined
      }
    >
      <div className={cn('transition-opacity', query.isFetching && page ? 'opacity-60' : '')} aria-busy={query.isFetching}>
        {query.isError ? <Alert tone="warning" title={translateApiError(query.error)} /> : page ? <PageFrame html={page.html} size={page.paperSize} title={t('settings:print.preview.title')} /> : <CardSkeleton className="h-96" />}
      </div>
      {large && page ? (
        <Dialog open onOpenChange={setLarge}>
          <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{t('settings:print.preview.title')}</DialogTitle>
              <DialogDescription>{t('settings:print.preview.body')}</DialogDescription>
            </DialogHeader>
            <PageFrame html={page.html} size={page.paperSize} title={t('settings:print.preview.larger')} />
          </DialogContent>
        </Dialog>
      ) : null}
    </SectionCard>
  );
}
