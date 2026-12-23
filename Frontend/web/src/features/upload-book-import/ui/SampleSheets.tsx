import { IMPORT_SAMPLES } from '@books/shared';
import { Download } from 'lucide-react';

import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { Button } from '../../../shared/ui/index.js';

const KINDS = ['sales', 'purchases'] as const;

/** Two small sheets with the titles the app knows, to fill in or to compare with. */
export function SampleSheets() {
  const { t } = useBookImportTranslation();
  return (
    <div className="mt-3 flex flex-wrap gap-3">
      {KINDS.map((kind) => (
        // The mark at the start tells Excel the file is UTF-8.
        <Button key={kind} type="button" size="sm" variant="outline" onClick={() => saveBlob(new Blob(['\uFEFF', IMPORT_SAMPLES[kind]], { type: 'text/csv;charset=utf-8' }), null, `sample-${kind}.csv`)}>
          <Download aria-hidden="true" className="size-4" />
          {t(kind === 'sales' ? 'bookImport:upload.sampleSales' : 'bookImport:upload.samplePurchases')}
        </Button>
      ))}
    </div>
  );
}
