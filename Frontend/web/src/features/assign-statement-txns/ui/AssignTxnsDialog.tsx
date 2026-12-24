import { BANK_RULE_TEXT_MAX, bankRuleText, defaultMastersPartyType, suggestBankRuleText } from '@books/shared';
import type { AssignTxnsBody, BankRuleDirection, StatementTxnResponse, TxnSelection } from '@books/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Trans } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';

import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import {
  MastersPartyPicker,
  NewMastersPartyFields,
  StatementPartyCombobox,
  useCompanyStateCode,
  useStatementParty,
} from '../../../entities/statement-party/index.js';
import type { MastersPartyKind, MastersPartyRef, PartyChoice } from '../../../entities/statement-party/index.js';
import { ApiError } from '../../../shared/api/client.js';
import {
  assignStatementTxns,
  createStatementParty,
  listStatementTxns,
  statementKeys,
} from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import {
  encodeFieldIssue,
  enumLabel,
  translateApiError,
  useFieldErrorText,
  useStatementTranslation,
} from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  RadioCards,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';

type MastersMode = 'link' | 'create' | 'ledger';

const SIDES = ['purchase', 'sales'] as const;

interface SideSummary {
  purchase: { count: number; total: string };
  sales: { count: number; total: string };
}

export interface AssignTxnsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selection: TxnSelection;
  count: number;
  /** Ids mode: the selected rows (their current sides are read from them). Empty in filter mode. */
  rows: StatementTxnResponse[];
  /** The applied detected-party filter, used to preselect the party. */
  presetPartyId?: string | undefined;
  /** Called after a successful assign, to clear the selection. */
  onAssigned: () => void;
  /** Called when the server says the selection is stale (409/404 without a field): clear it and refetch. */
  onStale: () => void;
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2';

/** Per-side counts and totals of the selection: from the rows in ids mode, from two count-only queries in filter mode. */
function useSideSummary(selection: TxnSelection, rows: StatementTxnResponse[], enabled: boolean): SideSummary | null {
  const companyKey = useCompanyKey();
  const filterMode = selection.mode === 'filter';
  const query = useQuery({
    queryKey: [...statementKeys.all(companyKey), 'side-breakdown', selection.mode === 'filter' ? selection.filter : null] as const,
    enabled: enabled && filterMode,
    queryFn: async () => {
      if (selection.mode !== 'filter') return null;
      const base = { ...selection.filter, assignment: 'unassigned' as const, pageSize: 1 };
      const [purchase, sales] = await Promise.all([
        listStatementTxns({ ...base, side: 'purchase' }),
        listStatementTxns({ ...base, side: 'sales' }),
      ]);
      const toSide = (r: typeof purchase) => ({
        count: r.summary.count,
        total: sumMoney([r.summary.totalDebit, r.summary.totalCredit]),
      });
      return { purchase: toSide(purchase), sales: toSide(sales) } satisfies SideSummary;
    },
  });
  return useMemo(() => {
    if (!filterMode) {
      const side = (name: 'purchase' | 'sales') => {
        const list = rows.filter((row) => row.side === name);
        return { count: list.length, total: sumMoney(list.map((row) => row.debit ?? row.credit ?? '0.00')) };
      };
      return { purchase: side('purchase'), sales: side('sales') };
    }
    return query.data ?? null;
  }, [filterMode, rows, query.data]);
}

/**
 * Errors are kept as tokens or keys, never as text, so an open dialog re-renders them in the
 * new language on a switch. A field error is a validation token (from the server's `fieldIssues`)
 * or a local marker (`LOCAL`); a banner is an `ApiError` translated when it renders.
 */
const LOCAL = 'local';
type LocalError = typeof LOCAL;
type FieldError = string | LocalError | undefined;

type Banner =
  | { kind: 'api'; error: unknown }
  | { kind: 'token'; token: string }
  | { kind: 'offline' };

interface FormErrors {
  party?: FieldError;
  masters?: FieldError;
  link?: FieldError;
  ledger?: FieldError;
  stateCode?: FieldError;
  words?: FieldError;
  banner?: Banner | undefined;
}

/** One direction when every row moves the same way, else both. In filter mode the rows are not here, so both. */
function directionOf(rows: StatementTxnResponse[]): BankRuleDirection {
  if (rows.length === 0) return 'any';
  if (rows.every((r) => r.debit !== null)) return 'debit';
  return rows.every((r) => r.credit !== null) ? 'credit' : 'any';
}

/**
 * "Add against party" (T-0411 WP-C, M2-D16): choose or create the statement
 * party, settle its Masters link (already linked, link to an existing Masters
 * party, or add it to Masters with Type and State), and confirm. The server
 * does all of it in one transaction.
 */
export function AssignTxnsDialog({
  open,
  onOpenChange,
  selection,
  count,
  rows,
  presetPartyId,
  onAssigned,
  onStale,
}: AssignTxnsDialogProps) {
  const { t } = useStatementTranslation();
  const fieldError = useFieldErrorText();
  const navigate = useNavigate();
  const invalidate = useInvalidateStatement();
  const canViewMasters = usePermission('masters.view');
  const canCreateMasters = usePermission('masters.create');
  const companyState = useCompanyStateCode();

  const [choice, setChoice] = useState<PartyChoice | null>(
    presetPartyId ? { kind: 'existing', id: presetPartyId, name: '' } : null,
  );
  const [modeOverride, setModeOverride] = useState<MastersMode | null>(null);
  const [linkOverride, setLinkOverride] = useState<MastersPartyRef | null | undefined>(undefined);
  const [ledgerTarget, setLedgerTarget] = useState<LedgerOption | null>(null);
  const [typeOverride, setTypeOverride] = useState<MastersPartyKind | null>(null);
  const [stateOverride, setStateOverride] = useState<string | null>(null);
  const [remember, setRemember] = useState(false);
  const [words, setWords] = useState(() => suggestBankRuleText(rows.map((r) => ({ narration: r.narration, reference: r.reference, partyRaw: r.detectedPartyRaw }))));
  const [errors, setErrors] = useState<FormErrors>({});
  /** A party created by a first attempt whose assign then failed: reused on retry so the name doesn't 409. */
  const createdParty = useRef<{ name: string; id: string } | null>(null);

  const existingId = choice?.kind === 'existing' ? choice.id : null;
  const partyQuery = useStatementParty(existingId, open);
  const party = partyQuery.data;

  // The preset party arrives without a name; fill it in once its detail loads.
  useEffect(() => {
    if (choice?.kind === 'existing' && choice.name === '' && party && party.id === choice.id) {
      setChoice({ kind: 'existing', id: party.id, name: party.name });
    }
  }, [choice, party]);

  const sides = useSideSummary(selection, rows, open);

  const unlinked = choice?.kind === 'create' || (party !== undefined && party.linkedParty === null && party.linkedLedger === null);
  const settledLedger = choice?.kind === 'existing' ? (party?.linkedLedger ?? null) : null;
  const linkedParty = choice?.kind === 'existing' ? (party?.linkedParty ?? null) : null;
  const matches: MastersPartyRef[] = useMemo(
    () => (choice?.kind === 'existing' && party ? party.mastersMatches : []),
    [choice, party],
  );
  const partyName = choice?.kind === 'existing' ? (party?.name ?? choice.name) : choice?.kind === 'create' ? choice.name : '';

  const defaultMode: MastersMode | null =
    matches.length === 1 && canViewMasters
      ? 'link'
      : matches.length === 0 && canCreateMasters
        ? 'create'
        : matches.length === 0 && canViewMasters
          ? 'link'
          : null;
  const mode = modeOverride ?? defaultMode;
  const linkTarget = linkOverride !== undefined ? linkOverride : matches.length === 1 ? (matches[0] ?? null) : null;

  const sidesUnion = {
    purchase: Boolean(party?.sidesPresent.purchase) || (sides?.purchase.count ?? 0) > 0,
    sales: Boolean(party?.sidesPresent.sales) || (sides?.sales.count ?? 0) > 0,
  };
  const partyType = typeOverride ?? defaultMastersPartyType(sidesUnion);
  const stateCode = stateOverride ?? companyState;
  const cannotSettleMasters = unlinked && !canViewMasters && !canCreateMasters;

  function resetMasters() {
    setModeOverride(null);
    setLinkOverride(undefined);
    setLedgerTarget(null);
    setTypeOverride(null);
    setStateOverride(null);
    setErrors({});
  }

  const mutation = useMutation({
    mutationFn: async (): Promise<{ count: number; partyId: string; createdMasters: MastersPartyKind | null; name: string }> => {
      if (!choice || choice.kind === 'none') throw new Error('no party');
      let partyId: string;
      let name = partyName;
      if (choice.kind === 'create') {
        if (createdParty.current && createdParty.current.name === choice.name) {
          partyId = createdParty.current.id;
        } else {
          const created = await createStatementParty({ name: choice.name });
          createdParty.current = { name: choice.name, id: created.id };
          partyId = created.id;
          name = created.name;
        }
      } else {
        partyId = choice.id;
      }
      const body: AssignTxnsBody = { partyId, selection };
      let createdMasters: MastersPartyKind | null = null;
      if (unlinked) {
        // `link` carries all three choices (T-0804 D4); the old `mastersParty` alias is no longer sent.
        if (mode === 'ledger' && ledgerTarget) {
          body.link = { mode: 'ledger', ledgerId: ledgerTarget.id };
        } else if (mode === 'link' && linkTarget) {
          body.link = { mode: 'link', partyId: linkTarget.id };
        } else {
          body.link = { mode: 'create', partyType, stateCode };
          createdMasters = partyType;
        }
      }
      // The next statement fills itself in (T-5501). Saved by the server together with this choice.
      if (remember) body.remember = { matchText: words.trim(), direction: directionOf(rows) };
      const result = await assignStatementTxns(body);
      return { count: result.count, partyId, createdMasters, name };
    },
  });

  function validate(): boolean {
    const next: FormErrors = {};
    if (!choice) next.party = LOCAL;
    if (unlinked && choice) {
      if (mode === null) next.masters = LOCAL;
      else if (mode === 'link' && !linkTarget) next.link = LOCAL;
      else if (mode === 'ledger' && !ledgerTarget) next.ledger = LOCAL;
      else if (mode === 'create' && !stateCode) next.stateCode = LOCAL;
    }
    if (remember && !bankRuleText.safeParse(words).success) next.words = LOCAL;
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function confirm() {
    if (!validate()) return;
    setErrors({});
    try {
      const result = await mutation.mutateAsync();
      void invalidate();
      toast({
        tone: 'success',
        title: t('statement:txns.assign.toast.added', { count: result.count, n: formatCount(result.count), name: result.name }),
        ...(result.createdMasters
          ? { description: t('statement:txns.assign.toast.mastersAdded', { context: result.createdMasters, name: result.name }) }
          : {}),
        action: { label: t('statement:txns.assign.toast.view'), onClick: () => void navigate(`/statement/parties/${result.partyId}`) },
      });
      onAssigned();
      onOpenChange(false);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setErrors({ banner: { kind: 'api', error } });
        return;
      }
      if (error.status === 0) {
        setErrors({ banner: { kind: 'offline' } });
        return;
      }
      const fields = error.fields ?? {};
      // These carry their own explanation (which ledger rule, which kind of link, which bank rule): show it whole.
      const explained = error.reason === 'STATEMENT_SETTLE_LEDGER_NOT_ALLOWED' || error.reason === 'STATEMENT_PARTY_ALREADY_LINKED' || error.reason === 'STATEMENT_RULE_EXISTS';
      if (explained) {
        setErrors({ banner: { kind: 'api', error } });
        return;
      }
      if (Object.keys(fields).length > 0) {
        // The first problem of a field as a token. A response with no code for it (a legacy
        // `fields`-only error) carries its message, which `useFieldErrorText` renders as "invalid".
        const first = (key: string): string | undefined => {
          const issue = error.fieldIssues?.[key]?.[0];
          if (issue) return encodeFieldIssue(issue);
          return fields[key]?.[0];
        };
        const party = first('partyId') ?? first('intoPartyId');
        const masters = first('link') ?? first('mastersParty') ?? first('mastersParty.name') ?? first('link.name');
        const link = first('link.partyId') ?? first('mastersParty.partyId');
        const ledger = first('link.ledgerId') ?? first('ledgerId');
        const stateCode = first('link.stateCode') ?? first('mastersParty.stateCode');
        const flags = first('filter.flags');
        setErrors({
          party,
          masters,
          link,
          ledger,
          stateCode,
          banner: flags
            ? { kind: 'token', token: flags }
            : party || masters || link || ledger || stateCode
              ? undefined
              : { kind: 'api', error },
        });
        return;
      }
      if (error.status === 409 || error.status === 404) {
        // The selection changed under us: say so, drop it and refetch. Nothing was assigned.
        toast({ tone: 'danger', title: translateApiError(error) });
        onStale();
        void invalidate();
        onOpenChange(false);
        return;
      }
      setErrors({ banner: { kind: 'api', error } });
    }
  }

  const loadingParty = existingId !== null && partyQuery.isLoading;

  const errorText = (value: FieldError, key: 'party' | 'masters' | 'link' | 'ledger' | 'stateCode' | 'words'): string | undefined =>
    value === undefined ? undefined : value === LOCAL ? t(`statement:txns.assign.error.${key}`) : fieldError(value);
  const mastersError = errorText(errors.masters, 'masters');
  const banner = errors.banner;
  const bannerText =
    banner === undefined
      ? undefined
      : banner.kind === 'offline'
        ? t('statement:txns.assign.error.offline')
        : banner.kind === 'token'
          ? fieldError(banner.token)
          : translateApiError(banner.error);

  return (
    <Dialog open={open} onOpenChange={(next) => !mutation.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t('statement:txns.assign.title', { count, n: formatCount(count) })}
          </DialogTitle>
          <DialogDescription>
            {t('statement:txns.assign.description')}
          </DialogDescription>
        </DialogHeader>

        {bannerText ? <Alert tone="danger" title={bannerText} /> : null}

        <FormField label={t('statement:txns.assign.field.party.label')} required {...withDefined('error', errorText(errors.party, 'party'))}>
          <StatementPartyCombobox
            value={choice}
            allowCreate
            aria-label={t('statement:txns.assign.field.party.label')}
            placeholder={t('statement:txns.assign.field.party.placeholder')}
            onChange={(next) => {
              setChoice(next);
              resetMasters();
            }}
          />
        </FormField>

        <div className="flex flex-col gap-1 rounded-md bg-surface-muted p-3 text-sm tabular-nums" aria-label={t('statement:txns.assign.summary.label')}>
          {sides ? (
            <>
              {SIDES.map((side) => (
                <span key={side}>
                  <Trans
                    t={t}
                    i18nKey="statement:txns.assign.summary.row"
                    count={sides[side].count}
                    values={{
                      side: enumLabel(t, 'statementSide', side, 'long'),
                      n: formatCount(sides[side].count),
                      amount: formatMoney(sides[side].total),
                    }}
                    components={{ b: <strong /> }}
                  />
                </span>
              ))}
            </>
          ) : (
            <Skeleton className="h-4 w-2/3" />
          )}
        </div>

        {choice ? (
          <section aria-label={t('statement:txns.assign.masters.heading')} className="flex flex-col gap-3 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-text">{t('statement:txns.assign.masters.heading')}</h3>
            {loadingParty ? (
              <Skeleton className="h-16 w-full" />
            ) : settledLedger ? (
              <p className="text-sm text-text">
                <Trans t={t} i18nKey="statement:txns.assign.masters.settled" values={{ name: settledLedger.name }} components={{ b: <strong /> }} />
              </p>
            ) : linkedParty ? (
              <p className="text-sm text-text">
                <Trans
                  t={t}
                  i18nKey="statement:txns.assign.masters.linked"
                  values={{ type: enumLabel(t, 'partyType', linkedParty.partyType), name: linkedParty.name }}
                  components={{ b: <strong /> }}
                />
              </p>
            ) : unlinked && cannotSettleMasters ? (
              <Alert
                tone="warning"
                title={t('statement:txns.assign.masters.denied.title')}
                description={t('statement:txns.assign.masters.denied.description')}
              />
            ) : unlinked ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm text-text-muted">{t('statement:txns.assign.masters.intro')}</p>
                {mastersError ? <Alert tone="danger" title={mastersError} /> : null}
                <RadioCards
                  aria-label={t('statement:txns.assign.masters.modeAria')}
                  columns={2}
                  value={mode}
                  onValueChange={(v) => {
                    setModeOverride(v as MastersMode);
                    setErrors({});
                  }}
                  options={[
                    ...(canViewMasters
                      ? [
                          {
                            value: 'link',
                            label: t('statement:txns.assign.masters.link.label'),
                            ...(matches.length === 1 && matches[0]
                              ? {
                                  description: t('statement:txns.assign.masters.link.exact', {
                                    type: enumLabel(t, 'partyType', matches[0].partyType),
                                    name: matches[0].name,
                                  }),
                                }
                              : {}),
                          },
                        ]
                      : []),
                    ...(canViewMasters
                      ? [
                          {
                            value: 'ledger',
                            label: t('statement:txns.assign.masters.ledger.label'),
                            description: t('statement:txns.assign.masters.ledger.description'),
                          },
                        ]
                      : []),
                    {
                      value: 'create',
                      label: t('statement:txns.assign.masters.create.label', { name: partyName }),
                      disabled: !canCreateMasters,
                      ...(!canCreateMasters
                        ? { description: t('statement:txns.assign.masters.create.denied') }
                        : {}),
                    },
                  ]}
                />
                {mode === 'link' && canViewMasters ? (
                  <FormField label={t('statement:txns.assign.field.mastersParty.label')} required {...withDefined('error', errorText(errors.link, 'link'))}>
                    <MastersPartyPicker
                      value={linkTarget}
                      exactMatches={matches}
                      onChange={(next) => {
                        setLinkOverride(next);
                        setErrors({});
                      }}
                    />
                  </FormField>
                ) : null}
                {mode === 'ledger' && canViewMasters ? (
                  <FormField label={t('statement:txns.assign.field.ledger.label')} required {...withDefined('error', errorText(errors.ledger, 'ledger'))}>
                    <LedgerCombobox
                      value={ledgerTarget}
                      clearable
                      placeholder={t('statement:parties.settle.placeholder')}
                      aria-label={t('statement:txns.assign.field.ledger.label')}
                      onChange={(next) => {
                        setLedgerTarget(next);
                        setErrors({});
                      }}
                    />
                  </FormField>
                ) : null}
                {mode === 'create' ? (
                  <div className="flex flex-col gap-3">
                    {matches.length > 0 ? (
                      <Alert tone="warning" title={t('statement:txns.assign.masters.exists', { name: partyName })} />
                    ) : null}
                    <NewMastersPartyFields
                      partyType={partyType}
                      onPartyTypeChange={setTypeOverride}
                      stateCode={stateCode}
                      onStateCodeChange={setStateOverride}
                      stateCodeError={errorText(errors.stateCode, 'stateCode')}
                    />
                    <p className="text-xs text-text-muted">
                      <Trans
                        t={t}
                        i18nKey="statement:txns.assign.masters.onlyBasics"
                        components={{
                          link: <Link className={LINK_CLASS} to="/masters/customers" onClick={() => onOpenChange(false)} />,
                        }}
                      />
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {choice ? (
          <section className="flex flex-col gap-3 border-t border-border pt-4">
            <Checkbox checked={remember} onChange={(e) => setRemember(e.target.checked)} label={t('statement:txns.assign.remember.label')} />
            {remember ? (
              <FormField
                label={t('statement:rules.words.label')}
                required
                hint={t('statement:rules.words.hint')}
                {...withDefined('error', errorText(errors.words, 'words'))}
              >
                <Input value={words} maxLength={BANK_RULE_TEXT_MAX} onChange={(e) => setWords(e.target.value)} />
              </FormField>
            ) : null}
          </section>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => void confirm()}
            loading={mutation.isPending}
            disabled={!choice || loadingParty || cannotSettleMasters}
          >
            {t('statement:txns.assign.open')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
