import type { BarcodeLookup } from '@books/shared';
import { Barcode, CircleAlert, CircleCheck } from 'lucide-react';
import { useRef, useState } from 'react';

import { useFeatureOn } from '../../../entities/company-settings/index.js';
import { lookUpBarcode } from '../../../shared/api/barcodes.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatQuantity } from '../../../shared/lib/money.js';
import { Input } from '../../../shared/ui/index.js';

export interface ScanBoxProps {
  onFound: (found: BarcodeLookup) => void;
  disabled?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Where a barcode scanner types. A scanner sends the number and Enter, often faster than the server answers, so the box
 * clears at once and the numbers wait their turn. Shows nothing in a company that does not use barcodes.
 */
export function ScanBox({ onFound, disabled, className }: ScanBoxProps) {
  const { t } = useAppTranslation('common');
  const on = useFeatureOn('barcodes');
  const [code, setCode] = useState('');
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);
  const queue = useRef(Promise.resolve());
  const found = useRef(onFound);
  found.current = onFound;
  if (!on) return null;

  const scan = () => {
    const typed = code.trim();
    if (typed === '') return;
    setCode('');
    queue.current = queue.current.then(async () => {
      try {
        const hit = await lookUpBarcode(typed);
        found.current(hit);
        setLast({ ok: true, text: t('scan.added', { item: hit.item.name, quantity: formatQuantity(hit.quantity), unit: hit.unit }) });
      } catch (error) {
        setLast({ ok: false, text: t('scan.failed', { code: typed, reason: translateApiError(error) }) });
      }
    });
  };

  return (
    <div className={`flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3 ${className ?? ''}`}>
      <div className="relative w-full sm:w-80">
        <Barcode aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <Input
          value={code}
          maxLength={60}
          autoComplete="off"
          disabled={disabled}
          className="pl-8"
          placeholder={t('scan.placeholder')}
          aria-label={t('scan.label')}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            // The form around it must not save on a scanner's Enter.
            e.preventDefault();
            e.stopPropagation();
            scan();
          }}
        />
      </div>
      <span role="status" className={`inline-flex items-center gap-1.5 text-sm ${last?.ok ? 'text-success' : 'text-danger'}`}>
        {last ? (
          <>
            {last.ok ? <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0" /> : <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />}
            {last.text}
          </>
        ) : null}
      </span>
    </div>
  );
}
