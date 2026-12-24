import { BOOK_IMPORT_MAX_FILES } from '@books/shared';
import type { BookImportView, ImportPurpose } from '@books/shared';
import { UploadCloud } from 'lucide-react';
import { useState } from 'react';
import type { DragEvent } from 'react';

import { SampleSheets } from './SampleSheets.js';
import { SHEET_MAX_MB, XML_MAX_MB, checkBookFiles, useUploadBookImport } from '../../../entities/book-import/index.js';
import type { FilesProblem } from '../../../entities/book-import/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { RadioCards, SectionCard, Spinner, cn } from '../../../shared/ui/index.js';

/** Where the files can come from. A sheet the person fills in has only one way. */
const SOURCES = {
  books: ['tally', 'busy', 'miracle', 'other'],
  documents: ['sheet'],
  shops: ['amazon', 'flipkart', 'meesho', 'otherShop'],
} as const satisfies Record<ImportPurpose, readonly string[]>;
type Source = (typeof SOURCES)[ImportPurpose][number];
const STEPS = ['s1', 's2', 's3', 's4'] as const;

/** Says how to get the files, then takes them. Uploading needs `imports.create`. */
export function UploadBookImport({ purpose, onUploaded }: { purpose: ImportPurpose; onUploaded: (created: BookImportView) => void }) {
  const { t } = useBookImportTranslation();
  const canCreate = usePermission('imports.create');
  const upload = useUploadBookImport();
  const [source, setSource] = useState<Source>(SOURCES[purpose][0]);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<FilesProblem | null>(null);

  if (!canCreate) return null;

  function send(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0 || upload.isPending) return;
    upload.reset();
    const bad = checkBookFiles(files, purpose !== 'books');
    setProblem(bad);
    if (!bad) upload.mutate({ files, purpose }, { onSuccess: onUploaded });
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    send(event.dataTransfer.files);
  }

  const problemText =
    problem === null
      ? null
      : problem.code === 'size'
        ? t('bookImport:upload.problem.size', { name: problem.name, maxMb: problem.maxMb })
        : problem.code === 'count'
          ? t('bookImport:upload.problem.count', { max: problem.max })
          : t(`bookImport:upload.problem.${problem.code}`);
  const error = problemText ?? (upload.isError ? translateApiError(upload.error) : null);

  return (
    <SectionCard title={t(`bookImport:purpose.${purpose}.from`)} bodyClassName="flex flex-col gap-5">
      {source !== 'sheet' ? (
      <RadioCards
        aria-label={t(`bookImport:purpose.${purpose}.from`)}
        columns={4}
        value={source}
        onValueChange={(next) => setSource(next as Source)}
        options={SOURCES[purpose].flatMap((s) => (s === 'sheet' ? [] : [{ value: s, label: t(`bookImport:upload.source.${s}`) }]))}
      />
      ) : null}
      <div>
        <h4 className="text-sm font-semibold text-text">{source === 'sheet' ? t('bookImport:upload.sheetTitle') : t('bookImport:upload.howTitle', { name: t(`bookImport:upload.source.${source}`) })}</h4>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-sm text-text-muted">
          {STEPS.map((step) => (
            <li key={step}>{t(`bookImport:upload.steps.${source}.${step}`)}</li>
          ))}
        </ol>
        {source === 'sheet' ? <SampleSheets /> : null}
      </div>
      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
          dragging ? 'border-primary bg-primary-subtle' : error ? 'border-danger bg-danger-subtle' : 'border-border-strong bg-surface-muted hover:bg-primary-subtle',
        )}
      >
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-surface text-primary shadow-card">
          {upload.isPending ? <Spinner className="size-6" /> : <UploadCloud className="size-6" />}
        </span>
        <span aria-live="polite" className="text-base font-medium text-text">
          {upload.isPending ? t('bookImport:upload.sending') : t('bookImport:upload.dropTitle')}
        </span>
        <span className="text-sm text-text-muted">
          {purpose === 'books'
            ? t('bookImport:upload.dropHint', { max: BOOK_IMPORT_MAX_FILES, xmlMb: XML_MAX_MB, sheetMb: SHEET_MAX_MB })
            : t('bookImport:upload.dropHintSheet', { max: BOOK_IMPORT_MAX_FILES, sheetMb: SHEET_MAX_MB })}
        </span>
        <input
          type="file"
          multiple
          accept={purpose === 'books' ? '.xml,.xlsx,.csv' : '.xlsx,.csv'}
          disabled={upload.isPending}
          aria-label={t('bookImport:upload.pick')}
          className="sr-only"
          onChange={(event) => {
            send(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </SectionCard>
  );
}
