import { PACKAGE_TYPES, putPackingListBody } from '@books/shared';
import type { PackageType, PackingListView } from '@books/shared';
import { Download, PackagePlus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import { countOf, newBox, progressOf, toBody, toDrafts, totalsOf } from './packing-draft.js';
import type { BoxDraft, LineProgress } from './packing-draft.js';
import { salesDocumentPath } from '../../entities/sales-document/index.js';
import { ApiError } from '../../shared/api/client.js';
import type { SalesSegmentType } from '../../shared/api/sales.js';
import { getPackingList, savePackingList } from '../../shared/api/salesPacking.js';
import { fetchPackingListPdf } from '../../shared/api/salesPdf.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { encodeFieldIssue, translateApiError, useFieldErrorText, useSalesTranslation, zodIssueToken } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { formatQuantity } from '../../shared/lib/money.js';
import {
  Alert,
  ApiErrorState,
  BackLink,
  Button,
  Can,
  DescriptionList,
  FormField,
  Input,
  LineEditor,
  PageContainer,
  PageHeader,
  PageSkeleton,
  SectionCard,
  Select,
  Textarea,
  toast,
} from '../../shared/ui/index.js';

/** `/sales/documents/:id/packing-list`: which goods are in which box, their weight and size, and the printed list. */
export function SalesPackingListPage() {
  const { t } = useSalesTranslation();
  const { id = '' } = useParams();
  const query = useModuleQuery(['sales', 'packing-list', id], (signal) => getPackingList(id, signal));
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('sales:packing.title')} />;
  if (!query.data) {
    return (
      <PageContainer>
        <PageSkeleton variant="detail" />
      </PageContainer>
    );
  }
  // A saved or reloaded list starts the editor afresh.
  return <PackingEditor key={query.data.version} list={query.data} onReload={() => void query.refetch()} />;
}

function PackingEditor({ list, onReload }: { list: PackingListView; onReload: () => void }) {
  const { t } = useSalesTranslation();
  const fieldError = useFieldErrorText();
  const { document: doc } = list;
  const mayEdit = usePermission('sales.edit');
  const editable = mayEdit && (doc.status === 'issued' || doc.status === 'posted');
  const saved = useMemo(() => toDrafts(list.boxes), [list.boxes]);
  const [boxes, setBoxes] = useState<BoxDraft[]>(saved);
  const [notes, setNotes] = useState(list.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [downloading, setDownloading] = useState(false);
  const save = useModuleMutation((body: Parameters<typeof savePackingList>[1]) => savePackingList(doc.id, body));
  const dirty = notes !== (list.notes ?? '') || JSON.stringify(boxes) !== JSON.stringify(saved);
  const progress = useMemo(() => progressOf(list.lines, boxes), [list.lines, boxes]);
  const totals = useMemo(() => totalsOf(boxes), [boxes]);
  const left = progress.filter((l) => l.state === 'open');
  const errorOf = (path: string) => fieldError(errors[path]) ?? undefined;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (next: BoxDraft[]) => {
    setBoxes(next);
    setErrors({});
    setFailure(null);
  };
  const setBox = (index: number, patch: Partial<BoxDraft>) => change(boxes.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  const addBox = (items: BoxDraft['items']) => change([...boxes, newBox(boxes, items)]);

  async function submit() {
    setFailure(null);
    const parsed = putPackingListBody.safeParse(toBody(boxes, notes, list.version));
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join('.')] ??= zodIssueToken(issue);
      setErrors(next);
      return;
    }
    try {
      await save.mutateAsync(parsed.data);
      toast({ tone: 'success', title: t('sales:packing.saved') });
    } catch (error) {
      if (error instanceof ApiError && error.fieldIssues) {
        setErrors(Object.fromEntries(Object.entries(error.fieldIssues).flatMap(([path, issues]) => (issues[0] ? [[path, encodeFieldIssue(issues[0])]] : []))));
      }
      setFailure(error);
    }
  }

  async function download() {
    setDownloading(true);
    try {
      const file = await fetchPackingListPdf(doc.id, true);
      saveBlob(file.blob, file.contentDisposition, `packing-list-${doc.number ?? ''}.pdf`);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setDownloading(false);
    }
  }

  const stale = failure instanceof ApiError && failure.reason === 'SALES_VERSION_CONFLICT';
  return (
    <PageContainer>
      <BackLink to={salesDocumentPath(doc.docType as SalesSegmentType, doc.id)}>{t('sales:packing.back', { number: doc.number ?? '' })}</BackLink>
      <PageHeader
        title={`${t('sales:packing.title')} · ${doc.number ?? t('sales:list.draft')}`}
        description={`${doc.customerName} · ${formatDate(doc.date)}`}
        actions={
          list.version > 0 ? (
            <Can permission="sales.print">
              <Button type="button" variant="outline" loading={downloading} disabled={dirty} {...(dirty ? { title: t('sales:packing.saveFirst') } : {})} onClick={() => void download()}>
                <Download aria-hidden="true" className="h-4 w-4" />
                {t('sales:packing.download')}
              </Button>
            </Can>
          ) : undefined
        }
      />
      {failure ? (
        <Alert
          tone="danger"
          title={translateApiError(failure)}
          description={
            stale ? (
              <Button type="button" size="sm" variant="outline" onClick={onReload}>
                {t('sales:entry.reload')}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {Object.keys(errors).length > 0 ? <Alert tone="danger" title={errors.boxes ?? t('sales:entry.fixErrors')} /> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {boxes.map((box, index) => (
            <BoxCard key={index} box={box} index={index} lines={progress} readOnly={!editable} errorOf={errorOf} onChange={(patch) => setBox(index, patch)} onRemove={() => change(boxes.filter((_, i) => i !== index))} />
          ))}
          {boxes.length === 0 ? <Alert tone="info" title={t('sales:packing.emptyTitle')} description={t('sales:packing.emptyBody')} /> : null}
          {editable ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => addBox([{ lineId: (left[0] ?? progress[0])?.lineId ?? '', quantity: '' }])}>
                <PackagePlus aria-hidden="true" className="h-4 w-4" />
                {t('sales:packing.addBox')}
              </Button>
              {left.length > 0 ? (
                <Button type="button" variant="outline" onClick={() => addBox(left.map((l) => ({ lineId: l.lineId, quantity: l.remaining })))}>
                  {t('sales:packing.packRest')}
                </Button>
              ) : null}
            </div>
          ) : null}
          <SectionCard title={t('sales:packing.notes')}>
            <Textarea rows={2} maxLength={1000} value={notes} disabled={!editable} aria-label={t('sales:packing.notes')} placeholder={t('sales:packing.notesHint')} onChange={(e) => setNotes(e.target.value)} />
          </SectionCard>
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-20">
          <SectionCard title={t('sales:packing.toPack')}>
            <ul className="flex flex-col gap-3 text-sm">
              {progress.map((l) => (
                <li key={l.lineId} className="flex flex-col">
                  <span className="font-medium text-text">{l.label}</span>
                  <span className={l.state === 'over' ? 'text-danger' : l.state === 'done' ? 'text-success' : 'text-text-muted'}>{t(`sales:packing.progress.${l.state}`, { packed: formatQuantity(l.packed), quantity: formatQuantity(l.quantity), unit: l.unit })}</span>
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title={t('sales:packing.totals')}>
            <DescriptionList
              items={[
                { label: t('sales:packing.totalBoxes'), value: <span className="num">{totals.boxes}</span> },
                { label: t('sales:packing.net'), value: <span className="num">{t('sales:packing.kg', { value: formatQuantity(totals.netWeightKg) })}</span> },
                { label: t('sales:packing.gross'), value: <span className="num">{t('sales:packing.kg', { value: formatQuantity(totals.grossWeightKg) })}</span> },
                { label: t('sales:packing.volume'), value: <span className="num">{t('sales:packing.cbm', { value: formatQuantity(totals.volumeCbm) })}</span> },
              ]}
            />
            {editable ? (
              <Button type="button" className="mt-4 w-full" loading={save.isPending} disabled={!dirty || boxes.length === 0} onClick={() => void submit()}>
                {t('sales:packing.save')}
              </Button>
            ) : null}
          </SectionCard>
        </div>
      </div>
    </PageContainer>
  );
}

/** Each number of a box row, with the name of its label. */
const RANGE_FIELDS = [
  ['boxFrom', 'from'],
  ['boxTo', 'to'],
] as const;
const SIZE_FIELDS = [
  ['lengthCm', 'length'],
  ['widthCm', 'width'],
  ['heightCm', 'height'],
  ['netWeightKg', 'netOne'],
  ['grossWeightKg', 'grossOne'],
] as const;

interface BoxCardProps {
  box: BoxDraft;
  index: number;
  lines: LineProgress[];
  readOnly: boolean;
  errorOf: (path: string) => string | undefined;
  onChange: (patch: Partial<BoxDraft>) => void;
  onRemove: () => void;
}

/** One row of identical boxes: their numbers, what one of them holds, its size and weight. */
function BoxCard({ box, index, lines, readOnly, errorOf, onChange, onRemove }: BoxCardProps) {
  const { t } = useSalesTranslation();
  const count = countOf(box);
  const at = `boxes.${index}`;
  const label = box.boxFrom === box.boxTo ? t('sales:packing.boxOne', { from: box.boxFrom }) : t('sales:packing.boxMany', { from: box.boxFrom, to: box.boxTo, count });
  const field = (key: 'boxFrom' | 'boxTo' | (typeof SIZE_FIELDS)[number][0], name: string) => {
    const error = errorOf(`${at}.${key}`);
    const wholeNumber = key === 'boxFrom' || key === 'boxTo';
    return (
      <FormField key={key} label={name} {...(error ? { error } : {})}>
        <Input
          inputMode={wholeNumber ? 'numeric' : 'decimal'}
          className="num text-right"
          maxLength={wholeNumber ? 5 : 12}
          autoComplete="off"
          value={box[key]}
          disabled={readOnly}
          onChange={(e) => {
            const value = e.target.value.replace(wholeNumber ? /\D/g : /[^\d.]/g, '');
            // Until a range is typed, the last box follows the first.
            onChange(key === 'boxFrom' && box.boxTo === box.boxFrom ? { boxFrom: value, boxTo: value } : { [key]: value });
          }}
        />
      </FormField>
    );
  };
  return (
    <SectionCard
      title={label}
      actions={
        readOnly ? undefined : (
          <Button type="button" variant="ghost" size="icon" aria-label={t('sales:packing.removeBox', { label })} onClick={onRemove}>
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {RANGE_FIELDS.map(([key, name]) => field(key, t(`sales:packing.${name}`)))}
          <FormField label={t('sales:packing.package')}>
            <Select value={box.packageType} disabled={readOnly} onValueChange={(v) => onChange({ packageType: v as PackageType })} options={PACKAGE_TYPES.map((p) => ({ value: p, label: t(`sales:packing.type.${p}`) }))} />
          </FormField>
        </div>
        <LineEditor
          title={t('sales:packing.contents')}
          rows={box.items}
          onChange={(items) => onChange({ items })}
          newRow={() => ({ lineId: (lines.find((l) => l.state === 'open' && !box.items.some((i) => i.lineId === l.lineId)) ?? lines[0])?.lineId ?? '', quantity: '' })}
          path={`${at}.items`}
          errorOf={errorOf}
          readOnly={readOnly}
          columns={[
            {
              key: 'lineId',
              label: t('sales:packing.item'),
              render: (row, set, name) => <Select aria-label={name} value={row.lineId} disabled={readOnly} onValueChange={(lineId) => set({ lineId })} options={lines.map((l) => ({ value: l.lineId, label: l.label }))} />,
            },
            {
              key: 'quantity',
              label: t('sales:packing.perBox'),
              width: 'md:w-36',
              render: (row, set, name) => (
                <Input aria-label={name} inputMode="decimal" className="num text-right" maxLength={14} autoComplete="off" value={row.quantity} disabled={readOnly} onChange={(e) => set({ quantity: e.target.value.replace(/[^\d.]/g, '') })} />
              ),
            },
          ]}
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-text">{t('sales:packing.sizeOf')}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {SIZE_FIELDS.map(([key, name]) => field(key, t(`sales:packing.${name}`)))}
          </div>
        </div>
        <FormField label={t('sales:packing.marks')}>
          <Input value={box.marks} maxLength={200} disabled={readOnly} autoComplete="off" placeholder={t('sales:packing.marksHint')} onChange={(e) => onChange({ marks: e.target.value })} />
        </FormField>
      </div>
    </SectionCard>
  );
}
