import { IMPORT_GROUP_KEYS, importVoucherType } from '@books/shared';
import type { BookImportMapping, BookImportView } from '@books/shared';
import { useId, useState } from 'react';

import { SheetAnswers } from './SheetAnswers.js';
import { ShopAnswer } from './ShopAnswer.js';
import { answersLeft, draftFrom, needsAnswers, shopIsReady, useSaveBookImportAnswers } from '../../../entities/book-import/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, translateApiError, useBookImportTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Alert, Button, Checkbox, FormField, Input, SectionCard, Select } from '../../../shared/ui/index.js';

interface QuestionListProps {
  title: string;
  hint: string;
  rows: Array<{ key: string; name: string; count: number }>;
  answers: Record<string, string>;
  options: Array<{ value: string; label: string }>;
  onAnswer: (key: string, value: string) => void;
  disabled: boolean;
}

function QuestionList({ title, hint, rows, answers, options, onAnswer, disabled }: QuestionListProps) {
  const { t } = useBookImportTranslation();
  const headingId = useId();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h4 id={headingId} className="text-sm font-semibold text-text">
        {title}
      </h4>
      <p className="text-sm text-text-muted">{hint}</p>
      <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
        {rows.map((row) => (
          <li key={row.key} className="grid items-center gap-2 px-3 py-2 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-text">{row.name}</p>
              <p className="text-xs tabular-nums text-text-muted">{t('bookImport:match.used', { count: row.count })}</p>
            </div>
            <Select
              aria-label={row.name}
              placeholder={t('bookImport:match.choose')}
              disabled={disabled}
              value={answers[row.key] ?? ''}
              onValueChange={(value) => onAnswer(row.key, value)}
              options={options}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The questions an import still has, and what to bring in. Saving reads the files again with the answers (`imports.edit`).
 * Mount it with `key={view.version}`, so a fresh read starts from the fresh answers.
 */
export function AnswerBookImport({ view }: { view: BookImportView }) {
  const { t } = useBookImportTranslation();
  const canEdit = usePermission('imports.edit');
  const save = useSaveBookImportAnswers(view.id);
  const [saved] = useState(() => draftFrom(view));
  const [draft, setDraft] = useState<BookImportMapping>(saved);
  const { analysis } = view;
  if (!analysis) return null;

  const set = (patch: Partial<BookImportMapping>): void => setDraft((d) => ({ ...d, ...patch }));
  const disabled = !canEdit || save.isPending;
  const asking = needsAnswers(analysis);
  const left = answersLeft(view, draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const groupOptions = IMPORT_GROUP_KEYS.map((k) => ({ value: k, label: t(`bookImport:group.${k}`) }));
  const books = view.purpose === 'books';
  // The columns of a shop file the app knows are not asked about.
  const sheets = analysis.shop?.recognised ? [] : analysis.sheets;
  const ready = view.purpose !== 'shops' || shopIsReady(draft.shop);
  if (!books && view.purpose !== 'shops' && sheets.length === 0) return null;
  const typeOptions = importVoucherType.options.map((v) => ({ value: v, label: enumLabel(t, 'voucherType', v) }));

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed && ready && !disabled) save.mutate({ mapping: draft, expectedVersion: view.version });
      }}
    >
      {view.purpose === 'shops' ? <ShopAnswer value={draft.shop} disabled={disabled} onChange={(shop) => set({ shop })} /> : null}

      {sheets.length > 0 ? (
        <SectionCard title={t('bookImport:sheet.title')} description={t('bookImport:sheet.description')} bodyClassName="flex flex-col gap-4">
          {sheets.map((sheet) => {
            const value = draft.sheets.find((s) => s.sheet === sheet.sheet);
            return value ? (
              <SheetAnswers
                key={sheet.sheet}
                purpose={view.purpose}
                saved={sheet}
                value={value}
                disabled={disabled}
                onChange={(next) => set({ sheets: draft.sheets.map((s) => (s.sheet === next.sheet ? next : s)) })}
              />
            ) : null;
          })}
        </SectionCard>
      ) : null}

      {analysis.groupsToMatch.length + analysis.accountsToMatch.length + analysis.voucherTypesToMatch.length > 0 ? (
        <SectionCard title={t('bookImport:match.title')} description={t('bookImport:match.description')} bodyClassName="flex flex-col gap-6">
          <QuestionList
            title={t('bookImport:match.groups')}
            hint={t('bookImport:match.groupsHint')}
            rows={analysis.groupsToMatch}
            answers={draft.groups}
            options={groupOptions}
            disabled={disabled}
            onAnswer={(key, value) => set({ groups: { ...draft.groups, [key]: value as BookImportMapping['groups'][string] } })}
          />
          <QuestionList
            title={t('bookImport:match.accounts')}
            hint={t('bookImport:match.accountsHint')}
            rows={analysis.accountsToMatch}
            answers={draft.accounts}
            options={groupOptions}
            disabled={disabled}
            onAnswer={(key, value) => set({ accounts: { ...draft.accounts, [key]: value as BookImportMapping['accounts'][string] } })}
          />
          <QuestionList
            title={t('bookImport:match.voucherTypes')}
            hint={t('bookImport:match.voucherTypesHint')}
            rows={analysis.voucherTypesToMatch}
            answers={draft.voucherTypes}
            options={typeOptions}
            disabled={disabled}
            onAnswer={(key, value) => set({ voucherTypes: { ...draft.voucherTypes, [key]: value as BookImportMapping['voucherTypes'][string] } })}
          />
        </SectionCard>
      ) : null}

      {books ? (
      <SectionCard title={t('bookImport:options.title')} bodyClassName="flex flex-col gap-4">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Checkbox label={t('bookImport:options.openings')} checked={draft.includeOpenings} disabled={disabled} onChange={(e) => set({ includeOpenings: e.target.checked })} />
          <Checkbox label={t('bookImport:options.items')} checked={draft.includeItems} disabled={disabled} onChange={(e) => set({ includeItems: e.target.checked })} />
          <Checkbox label={t('bookImport:options.entries')} checked={draft.includeEntries} disabled={disabled} onChange={(e) => set({ includeEntries: e.target.checked })} />
        </div>
        {draft.includeOpenings ? (
          <FormField label={t('bookImport:options.openingDate')} hint={t('bookImport:options.openingDateHint')} className="max-w-xs">
            <Input type="date" disabled={disabled} value={draft.openingDate ?? analysis.openingDate ?? ''} onChange={(e) => set({ openingDate: e.target.value || null })} />
          </FormField>
        ) : null}
      </SectionCard>
      ) : null}

      {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
      {canEdit && (asking || changed) ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={save.isPending} disabled={!changed || !ready}>
            {view.purpose === 'shops' && sheets.length === 0 ? t('bookImport:shop.save') : asking ? t('bookImport:match.save') : t('bookImport:options.save')}
          </Button>
          {left > 0 ? <span className="text-sm text-text-muted">{t('bookImport:match.left', { count: left, n: formatCount(left) })}</span> : null}
        </div>
      ) : null}
    </form>
  );
}
