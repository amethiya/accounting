import type { StatementUploadResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { MappingPreview } from './MappingPreview.js';
import { uploadFailureText } from '../../../entities/statement-upload/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { submitStatementMapping } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import {
  translateApiError,
  useFieldErrorText,
  useStatementTranslation,
} from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Checkbox,
  FormField,
  RadioCards,
  SegmentedControl,
  Select,
  toast,
} from '../../../shared/ui/index.js';
import {
  ALL_SHEETS,
  NO_COLUMN,
  activeCandidate,
  activeSheet,
  headerTexts,
  initialMappingState,
  mapServerFieldErrors,
  reconcile,
  takenByOthers,
  validateMapping,
} from '../model/mappingForm.js';
import type {
  AmountSign,
  AmountStyle,
  DateOrder,
  MappingError,
  MappingErrors,
  MappingFieldKey,
  MappingFormState,
} from '../model/mappingForm.js';

type Banner = { kind: 'offline' } | { kind: 'tokens'; tokens: string[] } | { kind: 'api'; error: unknown };

export interface MapColumnsStepProps {
  upload: StatementUploadResponse;
}

/**
 * The column-mapping step (T-0411 WP-B, M2-D18), shown inside the upload panel
 * while the upload is `needs_mapping`. The user picks the header row and the
 * columns for each field; the preview shows raw text only. Submit posts
 * `{ mapping, remember }` and polling resumes from the refreshed upload.
 */
export function MapColumnsStep({ upload }: MapColumnsStepProps) {
  const { t } = useStatementTranslation();
  const fieldError = useFieldErrorText();
  const errorText = (error: MappingError | undefined): string | undefined =>
    error === undefined ? undefined : 'guidance' in error ? t(`statement:mapping.error.${error.guidance}`) : fieldError(error.token);
  const canCreate = usePermission('statement.create');
  const invalidate = useInvalidateStatement();
  const request = upload.mappingRequest;

  const [state, setState] = useState<MappingFormState | null>(() => initialMappingState(upload));
  const [errors, setErrors] = useState<MappingErrors>({});
  const [banner, setBanner] = useState<Banner | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Parameters<typeof submitStatementMapping>[1]) => submitStatementMapping(upload.id, body),
    onSuccess: () => {
      toast({ tone: 'info', title: t('statement:mapping.step.toast') });
      void invalidate();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 0) {
        setBanner({ kind: 'offline' });
      } else if (error instanceof ApiError) {
        const mapped = mapServerFieldErrors(error.fields, error.fieldIssues);
        setErrors(mapped.errors);
        if (mapped.unmapped.length > 0) setBanner({ kind: 'tokens', tokens: mapped.unmapped });
        else setBanner(Object.keys(mapped.errors).length ? null : { kind: 'api', error });
      } else {
        setBanner({ kind: 'api', error });
      }
    },
  });

  const sheet = request && state ? activeSheet(request, state.sheet) : undefined;
  const candidate = state ? activeCandidate(sheet, state.headerRow) : undefined;
  const texts = useMemo(() => headerTexts(candidate), [candidate]);

  const warning = (
    <Alert
      tone="warning"
      title={uploadFailureText(t, upload.failureCode, 'COLUMN_MAPPING_REQUIRED')}
      description={t('statement:mapping.step.description')}
    />
  );
  const bannerText =
    banner === null
      ? undefined
      : banner.kind === 'offline'
        ? t('statement:mapping.step.offline')
        : banner.kind === 'tokens'
          ? banner.tokens.map((token) => fieldError(token)).join(' ')
          : translateApiError(banner.error);

  if (!request || !state) {
    return warning;
  }
  if (!canCreate) {
    return (
      <div className="flex flex-col gap-4">
        {warning}
        <Alert tone="info" title={t('statement:mapping.step.noPermission')} />
      </div>
    );
  }

  const current = state;

  function change(next: Partial<MappingFormState>) {
    setState({ ...current, ...next });
    setErrors({});
    setBanner(null);
  }

  function setColumn(key: MappingFieldKey, text: string) {
    change({ columns: { ...current.columns, [key]: text === NO_COLUMN ? '' : text } });
  }

  function chooseSheet(value: string) {
    const nextSheet = activeSheet(request as NonNullable<typeof request>, value);
    const first = nextSheet?.candidates[0];
    setState(reconcile({ ...current, sheet: value, headerRow: first?.headerRow ?? 1 }, headerTexts(first)));
    setErrors({});
    setBanner(null);
  }

  function chooseHeaderRow(value: string) {
    const row = Number.parseInt(value, 10);
    const next = activeCandidate(sheet, row);
    setState(reconcile({ ...current, headerRow: row }, headerTexts(next)));
    setErrors({});
    setBanner(null);
  }

  function submit() {
    const result = validateMapping(current, request as NonNullable<typeof request>);
    setErrors(result.errors);
    setBanner(null);
    if (result.body) mutation.mutate(result.body);
  }

  function columnSelect(key: MappingFieldKey, opts: { required: boolean; error?: MappingError | undefined }) {
    const taken = takenByOthers(current, key);
    const value = current.columns[key];
    const options = [
      ...(opts.required ? [] : [{ value: NO_COLUMN, label: t('statement:mapping.step.none') }]),
      ...texts.map((text) => ({ value: text, label: text, disabled: taken.has(text) })),
    ];
    return (
      <FormField
        key={key}
        label={t(`statement:mapping.field.${key}`)}
        required={opts.required}
        {...withDefined('error', errorText(opts.error))}
      >
        <Select
          aria-label={t(`statement:mapping.field.${key}`)}
          options={options}
          value={value === '' && !opts.required ? NO_COLUMN : value}
          onValueChange={(text) => setColumn(key, text)}
          placeholder={t('statement:mapping.step.choose')}
        />
      </FormField>
    );
  }

  const selects = {
    date: columnSelect('date', { required: true, error: errors.date }),
    narration: columnSelect('narration', { required: true, error: errors.narration }),
    reference: columnSelect('reference', { required: false, error: errors.reference }),
    balance: columnSelect('balance', { required: false, error: errors.balance }),
    debit: columnSelect('debit', { required: false, error: errors.debit }),
    credit: columnSelect('credit', { required: false, error: errors.credit }),
    amount: columnSelect('amount', { required: true, error: errors.amount }),
    drCr: columnSelect('drCr', { required: false, error: errors.drCr }),
  };
  const amountStyleOptions = [
    { value: 'separate', label: t('statement:mapping.step.amountStyle.separate') },
    { value: 'single', label: t('statement:mapping.step.amountStyle.single') },
  ];
  const amountSignOptions = [
    { value: 'negative_is_debit', label: t('statement:mapping.step.amountSign.negative_is_debit') },
    { value: 'negative_is_credit', label: t('statement:mapping.step.amountSign.negative_is_credit') },
  ];
  const dateOrderOptions = (['auto', 'DMY', 'MDY', 'YMD'] as const).map((value) => ({
    value,
    label: t(`statement:mapping.step.dateOrder.${value}`),
  }));
  const sheetOptions = [
    ...request.sheets.map((s) => ({ value: s.name ?? '', label: s.name ?? t('statement:mapping.step.sheetFallback') })),
    { value: ALL_SHEETS, label: t('statement:mapping.step.allSheets') },
  ];

  return (
    <div className="flex flex-col gap-5">
      {warning}
      {bannerText ? <Alert tone="danger" title={bannerText} /> : null}

      <fieldset disabled={mutation.isPending} className="flex min-w-0 flex-col gap-5">
        {request.sheets.length > 1 ? (
          <FormField label={t('statement:mapping.step.sheet')} {...withDefined('error', errorText(errors.sheet))}>
            <Select aria-label={t('statement:mapping.step.sheet')} options={sheetOptions} value={current.sheet} onValueChange={chooseSheet} />
          </FormField>
        ) : null}

        {sheet && sheet.candidates.length > 0 ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-text" id="header-row-label">
              {t('statement:mapping.step.headerRow')}
            </span>
            <RadioCards
              aria-label={t('statement:mapping.step.headerRow')}
              columns={1}
              options={sheet.candidates.map((option) => ({
                value: String(option.headerRow),
                label: t('statement:mapping.step.row', { row: option.headerRow }),
                description: option.headers.filter((h) => h.trim() !== '').join(' · '),
              }))}
              value={String(candidate?.headerRow ?? '')}
              onValueChange={chooseHeaderRow}
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-text">{t('statement:mapping.step.columns')}</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {selects.date}
            {selects.narration}
            {selects.reference}
            {selects.balance}
          </div>

          <FormField label={t('statement:mapping.step.amounts')} required {...withDefined('error', errorText(errors.amounts))}>
            <SegmentedControl
              aria-label={t('statement:mapping.step.amountsAria')}
              options={amountStyleOptions}
              value={current.amountStyle}
              onValueChange={(v) => change({ amountStyle: v as AmountStyle })}
              className="flex-wrap"
            />
          </FormField>
          {current.amountStyle === 'separate' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {selects.debit}
              {selects.credit}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {selects.amount}
              {selects.drCr}
              {current.columns.drCr === '' ? (
                <FormField
                  label={t('statement:mapping.step.negativeAre')}
                  required
                  {...withDefined('error', errorText(errors.amountSign))}
                  className="md:col-span-2"
                >
                  <SegmentedControl
                    aria-label={t('statement:mapping.step.negativeAre')}
                    options={amountSignOptions}
                    value={current.amountSign}
                    onValueChange={(v) => change({ amountSign: v as AmountSign })}
                  />
                </FormField>
              ) : null}
            </div>
          )}

          <FormField label={t('statement:mapping.step.dateFormat')}>
            <Select
              aria-label={t('statement:mapping.step.dateFormat')}
              options={dateOrderOptions}
              value={current.dateOrder}
              onValueChange={(v) => change({ dateOrder: v as DateOrder })}
            />
          </FormField>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-semibold text-text">{t('statement:mapping.step.preview')}</h3>
          <p className="text-sm text-text-muted">{t('statement:mapping.step.previewNote')}</p>
          <MappingPreview candidate={candidate} sampleRows={sheet?.sampleRows ?? []} state={current} />
          {sheet && candidate && candidate.headerRow !== sheet.candidates[0]?.headerRow ? (
            <p className="text-xs text-text-muted">{t('statement:mapping.step.previewMismatch')}</p>
          ) : null}
        </div>

        <Checkbox
          label={t('statement:mapping.step.remember.label')}
          hint={t('statement:mapping.step.remember.hint')}
          checked={current.remember}
          onChange={(e) => change({ remember: e.target.checked })}
        />
      </fieldset>

      <div>
        <Button type="button" onClick={submit} loading={mutation.isPending}>
          {t('statement:mapping.step.submit')}
        </Button>
      </div>
    </div>
  );
}
