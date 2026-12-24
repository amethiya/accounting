import { IMPORT_SHEET_KINDS_OF } from '@books/shared';
import type { BookImportSheetView, ImportPurpose, ImportSheetField, ImportSheetKind, ImportSheetMapping } from '@books/shared';

import { missingSheetFields, sheetFields, sheetNeedsReread, withColumn, withHeaderRow, withSheetKind } from '../../../entities/book-import/index.js';
import { useBookImportTranslation } from '../../../shared/i18n/index.js';
import { FormField, Input, Select, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';

const NONE = 'none';

export interface SheetAnswersProps {
  purpose: ImportPurpose;
  saved: BookImportSheetView;
  value: ImportSheetMapping;
  onChange: (next: ImportSheetMapping) => void;
  disabled: boolean;
}

/** What one sheet holds and which column is which, beside its first rows. */
export function SheetAnswers({ purpose, saved, value, onChange, disabled }: SheetAnswersProps) {
  const { t } = useBookImportTranslation();
  const reread = sheetNeedsReread(value, saved);
  const missing = reread ? [] : missingSheetFields(value);
  const label = saved.sheetName && saved.sheetName !== saved.fileName ? `${saved.fileName}: ${saved.sheetName}` : saved.fileName;
  const field = (name: string): string => t(`bookImport:sheet.field.${name as ImportSheetField}`);
  const columnOptions = [
    { value: NONE, label: t('bookImport:sheet.none') },
    ...saved.headers.map((h, i) => ({ value: String(i), label: h || t('bookImport:sheet.column', { n: i + 1 }) })),
  ];

  return (
    <section aria-label={label} className="flex flex-col gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="break-all text-sm font-semibold text-text">{label}</h4>
        <span className="text-xs tabular-nums text-text-muted">{t('bookImport:sheet.rows', { count: saved.rowCount })}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <FormField label={t('bookImport:sheet.holds')}>
          <Select
            disabled={disabled}
            value={value.kind}
            onValueChange={(kind) => onChange(withSheetKind(value, kind as ImportSheetKind))}
            options={IMPORT_SHEET_KINDS_OF[purpose].map((k) => ({ value: k, label: t(`bookImport:sheet.kind.${k}`) }))}
          />
        </FormField>
        {value.kind === 'skip' ? null : (
          <FormField label={t('bookImport:sheet.headerRow')}>
            <Input
              type="number"
              min={1}
              max={200}
              disabled={disabled}
              value={value.headerRow}
              onChange={(e) => {
                const row = Number(e.target.value);
                if (Number.isInteger(row) && row >= 1 && row <= 200) onChange(withHeaderRow(value, row));
              }}
            />
          </FormField>
        )}
      </div>
      {value.kind === 'skip' ? null : reread ? (
        <p className="text-sm text-text-muted">{t('bookImport:sheet.headerChanged')}</p>
      ) : (
        <>
          {missing.length > 0 ? (
            <p role="status" className="text-sm font-medium text-warning">
              {t('bookImport:sheet.missing', { fields: missing.map(field).join(', ') })}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {sheetFields(value.kind).map((name) => (
              <FormField key={name} label={field(name)} required={missing.includes(name)}>
                <Select
                  disabled={disabled}
                  value={value.columns[name] === undefined ? NONE : String(value.columns[name])}
                  onValueChange={(next) => onChange(withColumn(value, name, next === NONE ? null : Number(next)))}
                  options={columnOptions}
                />
              </FormField>
            ))}
          </div>
          <Table density="compact" maxHeight="none">
            <caption className="sr-only">{t('bookImport:sheet.sample', { name: label })}</caption>
            <TableHeader>
              <tr>
                {saved.headers.map((h, i) => (
                  <TableColumn key={i}>
                    {h || t('bookImport:sheet.column', { n: i + 1 })}
                  </TableColumn>
                ))}
              </tr>
            </TableHeader>
            <TableBody>
              {saved.sample.map((row, r) => (
                <TableRow key={r}>
                  {saved.headers.map((_, i) => (
                    <TableCell key={i} className="max-w-48 truncate">
                      {row[i] ?? ''}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  );
}
