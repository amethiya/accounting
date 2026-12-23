import { FolderInput } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { UploadBookImport } from '../../features/upload-book-import/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useBookImportTranslation } from '../../shared/i18n/index.js';
import { Button, FadeIn, PageHeader } from '../../shared/ui/index.js';
import { BookImportHistory } from '../../widgets/book-import-history/index.js';

/** `/import-books` (T-2103): how to get the old books out, the upload, and every earlier import. */
export function BookImportsPage() {
  const { t } = useBookImportTranslation();
  const navigate = useNavigate();
  const canExport = usePermission('exports.export');
  return (
    <FadeIn className="flex flex-col gap-6">
      <PageHeader
        icon={FolderInput}
        title={t('bookImport:page.title')}
        description={t('bookImport:page.description')}
        secondaryActions={
          canExport ? (
            <Button asChild variant="outline">
              <Link to="/export-books">{t('bookImport:page.exportLink')}</Link>
            </Button>
          ) : null
        }
      />
      <UploadBookImport onUploaded={(created) => navigate(`/import-books/${created.id}`)} />
      <BookImportHistory />
    </FadeIn>
  );
}
