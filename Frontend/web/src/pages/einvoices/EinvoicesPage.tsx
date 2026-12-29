import { EINVOICE_FILE_MAX, EINVOICE_STATUSES } from '@books/shared';
import type { EinvoiceAnswerResult, EinvoiceRow, EinvoiceStatus } from '@books/shared';
import { FileDown, QrCode, Send, Settings2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { EinvoiceDrawer } from './EinvoiceDrawer.js';
import { EinvoiceSetupPanel } from './EinvoiceSetupPanel.js';
import { ApiError } from '../../shared/api/client.js';
import { downloadEinvoiceFile, getEinvoiceSetup, listEinvoices, makeEinvoice, uploadEinvoiceAnswer } from '../../shared/api/einvoices.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { addDaysIso, formatDate, isIsoDate, todayIso } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, Button, PageHeader, RecordTable, SegmentedControl, Skeleton, StatusChip, col, toast } from '../../shared/ui/index.js';

const TONE = { needed: 'warning', done: 'success', cancelled: 'neutral', not_needed: 'neutral' } as const;
const VIEWS = ['sales_invoice', 'credit_note', 'setup'] as const;
const FILTERS = ['view', 'status', 'from', 'to', 'document'] as const;
const NO_SORT = [] as const;
const DAYS = 30;

interface Sent {
  done: number;
  failed: { number: string; message: string }[];
}
/** One after another, because each is a call to the government. Stops when the connection itself does not work. */
async function sendAll(rows: EinvoiceRow[], onStep: (done: number) => void): Promise<Sent> {
  const result: Sent = { done: 0, failed: [] };
  for (const row of rows) {
    try {
      await makeEinvoice(row.documentId);
      result.done += 1;
      onStep(result.done);
    } catch (error) {
      result.failed.push({ number: row.number ?? '', message: translateApiError(error) });
      if (!(error instanceof ApiError) || error.reason !== 'GST_CONNECT_REFUSED') break;
    }
  }
  return result;
}

/** `/gst/einvoices` (T-7102): what still needs an e-invoice, the file for the government site and its answer, or straight from here. */
export function EinvoicesPage() {
  const { t } = useGstTranslation();
  const list = useListQueryParams({ allowedSortKeys: NO_SORT, filterKeys: FILTERS });
  const { filters } = list;
  const view = VIEWS.find((v) => v === filters['view']) ?? 'sales_invoice';
  const status: EinvoiceStatus = EINVOICE_STATUSES.find((s) => s === filters['status']) ?? 'needed';
  const to = isIsoDate(filters['to']) ? filters['to'] : todayIso();
  const from = isIsoDate(filters['from']) ? filters['from'] : addDaysIso(to, -DAYS);
  // Another page may link straight to one document.
  const [documentId, setDocumentId] = useState<string | null>(filters['document'] ?? null);
  const canExport = usePermission('einvoice.export');
  const canEdit = usePermission('einvoice.edit');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState<Sent | null>(null);
  const [answer, setAnswer] = useState<EinvoiceAnswerResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setup = useModuleQuery(['einvoices', 'setup'], getEinvoiceSetup);
  const on = setup.data?.on === true;
  const connection = setup.data?.connection;
  const params = { from, to, docType: view === 'setup' ? ('sales_invoice' as const) : view, status, search: list.search || undefined, page: list.page, pageSize: list.pageSize };
  const query = useModuleQuery(['einvoices', 'list', params], (signal) => listEinvoices(params, signal), view !== 'setup');
  const file = useModuleMutation(downloadEinvoiceFile);
  const send = useModuleMutation((rows: EinvoiceRow[]) => sendAll(rows, setStep));
  const upload = useModuleMutation(uploadEinvoiceAnswer);
  const counts = query.data?.counts;
  const chosen = (query.data?.data ?? []).filter((r) => selected.has(r.documentId) && r.problems.length === 0);
  const canSend = canEdit && connection?.on === true;

  const go = (patch: Record<string, string | null>) => {
    setSelected(new Set());
    setSent(null);
    setAnswer(null);
    list.setFilters(patch);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={QrCode}
        title={t('gst:einvoice.title')}
        description={t('gst:einvoice.description')}
        breadcrumbs={
          <Link to="/gst" className="text-sm text-primary underline underline-offset-2">
            {t('gst:settings.back')}
          </Link>
        }
        actions={
          view === 'setup' ? null : (
            <div className="flex flex-wrap gap-2">
              {canEdit && on ? (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept=".xlsx,.json"
                    aria-label={t('gst:einvoice.answer.button')}
                    onChange={(e) => {
                      const picked = e.target.files?.[0];
                      e.target.value = '';
                      if (picked) upload.mutate(picked, { onSuccess: setAnswer, onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }) });
                    }}
                  />
                  <Button variant="outline" loading={upload.isPending} onClick={() => fileRef.current?.click()}>
                    <Upload aria-hidden="true" className="h-4 w-4" />
                    {t('gst:einvoice.answer.button')}
                  </Button>
                </>
              ) : null}
              {on ? null : (
                <Button variant="outline" onClick={() => go({ view: 'setup' })}>
                <Settings2 aria-hidden="true" className="h-4 w-4" />
                {t('gst:einvoice.setup.title')}
              </Button>
              )}
            </div>
          )
        }
      />
      <SegmentedControl aria-label={t('gst:eway.show')} options={VIEWS.map((v) => ({ value: v, label: t(`gst:einvoice.view.${v}`) }))} value={view} onValueChange={(v) => go({ view: v === 'sales_invoice' ? null : v, status: null })} />

      {setup.isError ? <ApiErrorState error={setup.error} onRetry={() => void setup.refetch()} what={t('gst:einvoice.title')} /> : null}
      {view === 'setup' ? (
        setup.data ? (
          <EinvoiceSetupPanel setup={setup.data} />
        ) : setup.isLoading ? (
          <Skeleton className="h-64" />
        ) : null
      ) : (
        <>
          {setup.data && !on ? (
            <Alert
              tone="info"
              title={t('gst:einvoice.offTitle')}
              description={t('gst:einvoice.offBody', { limit: formatMoney(setup.data.rules.turnoverLimit) })}
            />
          ) : null}
          {on && connection?.on ? (
            <Alert tone={connection.practice ? 'warning' : 'info'} title={t(connection.practice ? 'gst:connect.practiceNote' : 'gst:connect.liveNote')} />
          ) : on ? (
            <Alert tone="info" title={t('gst:einvoice.portalNote')} />
          ) : null}
          {answer ? (
            <Alert
              tone={answer.skipped.length > 0 ? 'warning' : 'success'}
              title={t('gst:einvoice.answer.saved', { count: answer.saved })}
              description={
                <ul className="list-disc pl-5">
                  {answer.withoutQr > 0 ? <li>{t('gst:einvoice.answer.withoutQr', { count: answer.withoutQr })}</li> : null}
                  {answer.skipped.map((s, i) => (
                    <li key={`${s.number}:${i}`}>{`${s.number}: ${t(`gst:einvoice.answer.why.${s.why}`)}`}</li>
                  ))}
                </ul>
              }
            />
          ) : null}
          {sent ? (
            <Alert
              tone={sent.failed.length > 0 ? 'warning' : 'success'}
              title={t('gst:einvoice.sent', { count: sent.done })}
              description={
                sent.failed.length > 0 ? (
                  <ul className="list-disc pl-5">
                    {sent.failed.map((f) => (
                      <li key={f.number}>{`${f.number}: ${f.message}`}</li>
                    ))}
                  </ul>
                ) : undefined
              }
            />
          ) : null}
          <RecordTable<EinvoiceRow>
            tableId="gst.einvoices"
            query={query}
            list={list}
            what={t('gst:einvoice.title')}
            searchPlaceholder={t('gst:eway.search')}
            filterFields={[{ type: 'daterange', from: 'from', to: 'to', label: t('gst:eway.dates') }]}
            getRowId={(r) => r.documentId}
            onRowClick={(r) => setDocumentId(r.documentId)}
            emptyTitle={t(`gst:einvoice.empty.${status}`)}
            emptyBody={t('gst:eway.emptyBody', { from: formatDate(from), to: formatDate(to) })}
            toolbarStart={
              <SegmentedControl
                aria-label={t('gst:eway.field.status')}
                options={EINVOICE_STATUSES.map((s) => ({ value: s, label: counts ? `${t(`gst:einvoice.status.${s}`)} (${counts[s]})` : t(`gst:einvoice.status.${s}`) }))}
                value={status}
                onValueChange={(s) => go({ status: s === 'needed' ? null : s })}
              />
            }
            {...(status === 'needed' && (canExport || canSend)
              ? {
                  selection: {
                    selectedIds: selected,
                    onSelectedIdsChange: setSelected,
                    getRowLabel: (r: EinvoiceRow) => t('gst:eway.selectRow', { number: r.number ?? '' }),
                    selectAllLabel: t('gst:eway.selectAll'),
                  },
                }
              : {})}
            notice={
              selected.size > 0 ? (
                <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-muted p-3" role="region" aria-label={t('gst:einvoice.chosenTitle')}>
                  <p role="status" className="text-sm font-medium">
                    {send.isPending ? t('gst:einvoice.sending', { done: step, count: chosen.length }) : t('gst:einvoice.chosen', { count: chosen.length })}
                    {!send.isPending && chosen.length < selected.size ? ` ${t('gst:eway.leftOut', { count: selected.size - chosen.length })}` : ''}
                  </p>
                  {canSend ? (
                    <Button
                      size="sm"
                      loading={send.isPending}
                      disabled={chosen.length === 0}
                      onClick={() => {
                        setStep(0);
                        setSent(null);
                        send.mutate(chosen, {
                          onSuccess: (result) => {
                            setSent(result);
                            setSelected(new Set());
                          },
                        });
                      }}
                    >
                      <Send aria-hidden="true" className="h-4 w-4" />
                      {t('gst:connect.getNumbers')}
                    </Button>
                  ) : null}
                  {canExport ? (
                    <Button
                      size="sm"
                      variant={canSend ? 'outline' : 'primary'}
                      loading={file.isPending}
                      disabled={send.isPending || chosen.length === 0 || chosen.length > EINVOICE_FILE_MAX}
                      onClick={() =>
                        file.mutate(chosen.map((r) => r.documentId), {
                          onSuccess: (f) => {
                            saveBlob(f.blob, f.contentDisposition, 'e-invoices.json');
                            setSelected(new Set());
                            toast({ tone: 'success', title: t('gst:einvoice.fileMade') });
                          },
                          onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
                        })
                      }
                    >
                      <FileDown aria-hidden="true" className="h-4 w-4" />
                      {t('gst:eway.download')}
                    </Button>
                  ) : null}
                </div>
              ) : undefined
            }
            columns={[
              col('number', t('gst:eway.col.document'), (r) => <span className="font-medium">{r.number}</span>, { mobile: 'title' }),
              col('date', t('gst:eway.col.date'), (r) => formatDate(r.date), { kind: 'date' }),
              col('customer', t('gst:eway.col.customer'), (r) => r.customerName, { mobile: 'subtitle' }),
              col('gstin', t('gst:einvoice.col.gstin'), (r) => r.customerGstin ?? t('gst:einvoice.abroad')),
              col('value', t('gst:einvoice.col.value'), (r) => formatMoney(r.value), { kind: 'money' }),
              ...(status === 'done' || status === 'cancelled'
                ? [col<EinvoiceRow>('ack', t('gst:einvoice.field.ackDate'), (r) => (r.ackAt ? formatDate(r.ackAt) : ''), { kind: 'date' })]
                : []),
              col('status', t('gst:eway.field.status'), (r) =>
                r.problems.length > 0 ? (
                  <StatusChip tone="danger">{t('gst:eway.toFix')}</StatusChip>
                ) : r.practice ? (
                  <StatusChip tone="warning">{t('gst:connect.practice')}</StatusChip>
                ) : (
                  <StatusChip tone={TONE[r.status]}>{t(r.fileMadeAt && r.status === 'needed' ? 'gst:einvoice.status.fileMade' : `gst:einvoice.status.${r.status}`)}</StatusChip>
                ),
                { kind: 'status' },
              ),
            ]}
          />
        </>
      )}
      {setup.data ? <EinvoiceDrawer documentId={documentId} setup={setup.data} onClose={() => setDocumentId(null)} /> : null}
    </div>
  );
}
