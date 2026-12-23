import { BULK_CLIENTS_MAX } from '@books/shared';
import type { BulkClientsResult } from '@books/shared';
import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';

import { parseClients } from './parseClients.js';
import type { ClientRow } from './parseClients.js';
import { useInvalidatePartners } from '../../entities/partner/index.js';
import { bulkAddClients } from '../../shared/api/index.js';
import { translateApiError, translateFieldIssue, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Drawer, FormField, Select, StatusChip, Textarea, toast } from '../../shared/ui/index.js';

/** Each new company gets its own default books, so rows are created in small groups to keep every request short. */
const GROUP_SIZE = 25;

export interface BulkAddClientsDrawerProps {
  firms: { id: string; name: string }[];
  onClose: () => void;
}

/** Paste (or choose a CSV of) client companies, see every problem by row, then add them all (M44). Mount it to open it. */
export function BulkAddClientsDrawer({ firms, onClose }: BulkAddClientsDrawerProps) {
  const { t } = useAppTranslation(['partners', 'common']);
  const invalidate = useInvalidatePartners();
  const fileInput = useRef<HTMLInputElement>(null);
  const [firmId, setFirmId] = useState(firms[0]?.id ?? '');
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<{ rows: ClientRow[]; result: BulkClientsResult } | null>(null);
  const [added, setAdded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problems = checked?.result.rows.filter((row) => row.issues.length > 0).length ?? 0;
  const total = checked?.rows.length ?? 0;

  const edit = (value: string) => {
    setText(value);
    setChecked(null);
    setError(null);
  };

  async function readFile(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = '';
    if (!file) return;
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) {
      setError(t('partners:clients.fileType'));
      return;
    }
    edit(await file.text());
  }

  async function check() {
    setError(null);
    const rows = parseClients(text);
    if (rows.length === 0 || rows.length > BULK_CLIENTS_MAX) {
      setError(rows.length === 0 ? t('partners:clients.noRows') : t('partners:clients.tooMany', { count: rows.length, max: BULK_CLIENTS_MAX }));
      return;
    }
    setBusy(true);
    try {
      setChecked({ rows, result: await bulkAddClients(firmId, { dryRun: true, rows }) });
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!checked) return;
    setBusy(true);
    setError(null);
    let done = 0;
    try {
      while (done < checked.rows.length) {
        const rows = checked.rows.slice(done, done + GROUP_SIZE);
        await bulkAddClients(firmId, { dryRun: false, rows });
        done += rows.length;
        setAdded(done);
      }
      toast({ tone: 'success', title: t('partners:clients.added', { count: done }) });
      onClose();
    } catch (e) {
      const reason = translateApiError(e);
      // Finished groups are saved. Leave only the rest, so trying again never adds a client twice.
      setError(done > 0 ? `${t('partners:clients.partial', { count: done })} ${reason}` : reason);
      const rest = checked.rows.slice(done);
      setText(rest.map((row) => [row.name, row.gstin, row.pan, row.stateCode, row.legalName].join('\t')).join('\n'));
      setChecked(null);
      setAdded(0);
    } finally {
      setBusy(false);
      void invalidate();
    }
  }

  const footer = (
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="secondary" disabled={busy} onClick={checked ? () => setChecked(null) : onClose}>
        {checked ? t('partners:clients.back') : t('common:actions.cancel')}
      </Button>
      {checked ? (
        <Button type="button" loading={busy} disabled={problems > 0} onClick={() => void add()}>
          {busy ? t('partners:clients.adding', { done: added, total }) : t('partners:clients.add', { count: total })}
        </Button>
      ) : (
        <Button type="button" loading={busy} disabled={text.trim() === ''} onClick={() => void check()}>
          {t('partners:clients.check')}
        </Button>
      )}
    </div>
  );

  return (
    <Drawer open onOpenChange={(open) => !open && !busy && onClose()} size="lg" title={t('partners:clients.title')} description={t('partners:clients.description')} footer={footer}>
      <div className="flex flex-col gap-4">
        {error ? <Alert tone="danger" title={error} /> : null}
        {checked ? (
          <>
            {problems > 0 ? (
              <Alert tone="warning" title={t('partners:clients.problems', { count: problems })} description={t('partners:clients.problemsHint')} />
            ) : (
              <Alert tone="success" title={t('partners:clients.allGood', { count: total })} />
            )}
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
              {checked.result.rows.map((row) => (
                <li key={row.index} className="flex flex-col gap-1 px-3 py-2 text-sm">
                  <span className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words font-medium text-text">
                      {row.index + 1}. {row.name || t('partners:clients.nameMissing')}
                    </span>
                    <StatusChip size="sm" tone={row.issues.length > 0 ? 'danger' : 'success'}>
                      {row.issues.length > 0 ? t('partners:clients.fix') : t('partners:clients.ready')}
                    </StatusChip>
                  </span>
                  {row.gstin ? <span className="tabular-nums text-xs text-text-muted">{row.gstin}</span> : null}
                  {row.issues.map((issue) => (
                    <span key={`${issue.field}:${issue.code}`} className="text-xs text-danger">
                      {t(`partners:clients.field.${issue.field}`)}: {translateFieldIssue(issue, undefined)}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {firms.length > 1 ? (
              <FormField label={t('partners:clients.firm')}>
                <Select value={firmId} onValueChange={setFirmId} options={firms.map((firm) => ({ value: firm.id, label: firm.name }))} />
              </FormField>
            ) : null}
            <FormField label={t('partners:clients.paste')} hint={t('partners:clients.pasteHint')}>
              <Textarea rows={12} value={text} onChange={(e) => edit(e.target.value)} placeholder={t('partners:clients.placeholder')} />
            </FormField>
            <div>
              <input ref={fileInput} type="file" accept=".csv,.tsv,.txt" className="hidden" aria-label={t('partners:clients.file')} onChange={(e) => void readFile(e.target.files?.[0])} />
              <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                <FileUp className="h-4 w-4" aria-hidden="true" />
                {t('partners:clients.file')}
              </Button>
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
