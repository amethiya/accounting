import type { ImportPurpose } from '@books/shared';
import { FileSpreadsheet, FolderInput, Store } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { IMPORT_PATHS } from '../../entities/book-import/index.js';
import { UploadBookImport } from '../../features/upload-book-import/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useBookImportTranslation } from '../../shared/i18n/index.js';
import { Button, FadeIn, PageHeader } from '../../shared/ui/index.js';
import { BookImportHistory } from '../../widgets/book-import-history/index.js';
import { OnlineShops } from '../../widgets/online-shops/index.js';

export const PURPOSE_ICONS = { books: FolderInput, documents: FileSpreadsheet, shops: Store } as const;

/**
 * `/import-books` (T-2103), `/import-documents` (T-5701) and `/online-sales` (T-5702): how to get the files, the upload, and
 * every earlier import of that kind.
 */
export function BookImportsPage({ purpose }: { purpose: ImportPurpose }) {
  const { t } = useBookImportTranslation();
  const navigate = useNavigate();
  const canExport = usePermission('exports.export');
  return (
    <FadeIn className="flex flex-col gap-6">
      <PageHeader
        icon={PURPOSE_ICONS[purpose]}
        title={t(`bookImport:purpose.${purpose}.title`)}
        description={t(`bookImport:purpose.${purpose}.description`)}
        secondaryActions={
          canExport && purpose === 'books' ? (
            <Button asChild variant="outline">
              <Link to="/export-books">{t('bookImport:page.exportLink')}</Link>
            </Button>
          ) : null
        }
      />
      <UploadBookImport purpose={purpose} onUploaded={(created) => navigate(`${IMPORT_PATHS[purpose]}/${created.id}`)} />
      {purpose === 'shops' ? <OnlineShops /> : null}
      <BookImportHistory purpose={purpose} />
    </FadeIn>
  );
}
