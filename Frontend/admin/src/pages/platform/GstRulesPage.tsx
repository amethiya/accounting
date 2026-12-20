import type { GstRuleView, GstUqcCode } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Landmark, Plus, Ruler } from 'lucide-react';
import { useMemo, useState } from 'react';

import { AddGstRuleDialog } from '../../features/add-gst-rule/index.js';
import { ApiError, getGstRules, getUqcCodes } from '../../shared/api/index.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatRuleValue, todayIst } from '../../shared/lib/gst-rule-format.js';
import { formatDateTimeIst } from '../../shared/lib/retention-format.js';
import {
  Alert,
  Button,
  Can,
  DataTable,
  EmptyState,
  PageContainer,
  PageHeader,
  SearchInput,
  SectionCard,
  Skeleton,
  StatusChip,
} from '../../shared/ui/index.js';
import type { DataTableProps } from '../../shared/ui/index.js';

type UqcColumns = DataTableProps<GstUqcCode>['columns'];

/**
 * Platform > GST rules (T-1916). Current statutory values with their full effective-dated history, an append-only
 * "Add change" dialog, and the read-only UQC list. The server gates both reads on `settings.view` at platform scope; a 403
 * shows the no-access state, so the page fails closed when opened by URL.
 */
export function GstRulesPage() {
  const { t, i18n } = useAppTranslation(['gstRules', 'common']);
  const lang = i18n.language;
  const canEdit = usePermission('settings.edit');

  const rulesQuery = useQuery({ queryKey: ['platform', 'gst-rules'], queryFn: ({ signal }) => getGstRules(signal), retry: false });
  const uqcQuery = useQuery({ queryKey: ['platform', 'uqc-codes'], queryFn: ({ signal }) => getUqcCodes(signal), retry: false });

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<{ open: boolean; key: string | null }>({ open: false, key: null });
  const [uqcSearch, setUqcSearch] = useState('');

  const ruleName = (key: string): string => {
    const k = `names.${key}.name`;
    return i18n.exists(`gstRules:${k}`) ? t(`gstRules:${k}` as never) : key;
  };
  const ruleHelp = (key: string): string | null => {
    const k = `names.${key}.help`;
    return i18n.exists(`gstRules:${k}`) ? t(`gstRules:${k}` as never) : null;
  };

  const today = todayIst();
  const rules = useMemo(() => rulesQuery.data?.rules ?? [], [rulesQuery.data]);
  const currentByKey = useMemo(() => Object.fromEntries(rules.map((r) => [r.key, r.current])) as Record<string, GstRuleView>, [rules]);

  const uqcRows = useMemo(() => {
    const needle = uqcSearch.trim().toLowerCase();
    const all = uqcQuery.data ?? [];
    return needle === '' ? all : all.filter((c) => c.code.toLowerCase().includes(needle) || c.description.toLowerCase().includes(needle));
  }, [uqcQuery.data, uqcSearch]);

  const uqcColumns = useMemo<UqcColumns>(
    () => [
      { id: 'code', header: t('gstRules:uqc.code'), meta: { mobile: 'title' }, cell: ({ row }) => <span className="font-mono font-medium">{row.original.code}</span> },
      { id: 'description', header: t('gstRules:uqc.description_col'), meta: { mobile: 'subtitle' }, cell: ({ row }) => row.original.description },
      {
        id: 'kind',
        header: t('gstRules:uqc.kind'),
        meta: { kind: 'status', mobile: 'detail' },
        cell: ({ row }) => (
          <StatusChip tone={row.original.kind === 'quantity' ? 'primary' : 'neutral'}>
            {row.original.kind === 'quantity' ? t('gstRules:uqc.kindQuantity') : t('gstRules:uqc.kindOther')}
          </StatusChip>
        ),
      },
    ],
    [t],
  );

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const addButton = (
    <Can permission="settings.edit">
      <Button onClick={() => setDialog({ open: true, key: null })}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t('gstRules:addChange')}
      </Button>
    </Can>
  );
  const header = <PageHeader icon={Landmark} title={t('gstRules:title')} description={t('gstRules:description')} primaryAction={addButton} />;

  if (rulesQuery.isError) {
    const forbidden = rulesQuery.error instanceof ApiError && rulesQuery.error.status === 403;
    return (
      <PageContainer width="wide">
        <PageHeader icon={Landmark} title={t('gstRules:title')} description={t('gstRules:description')} />
        {forbidden ? (
          <EmptyState title={t('gstRules:error.noAccessTitle')} description={t('gstRules:error.noAccess')} />
        ) : (
          <>
            <Alert tone="danger" title={t('gstRules:error.title')} description={translateApiError(rulesQuery.error)} />
            <div>
              <Button variant="secondary" onClick={() => void rulesQuery.refetch()}>
                {t('gstRules:error.retry')}
              </Button>
            </div>
          </>
        )}
      </PageContainer>
    );
  }

  if (!rulesQuery.data) {
    return (
      <PageContainer width="wide">
        {header}
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">{t('common:state.loading')}</span>
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer width="wide">
      {header}

      <SectionCard title={t('gstRules:rules.title')} description={t('gstRules:rules.description')} bodyClassName="p-0">
        {rules.length === 0 ? (
          <EmptyState variant="inline" icon={Landmark} title={t('gstRules:rules.empty')} />
        ) : (
          <div>
            <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_auto] gap-4 border-b border-border bg-surface-muted px-4 py-2 text-xs font-medium uppercase tracking-wide text-text-muted lg:grid">
              <span>{t('gstRules:rules.rule')}</span>
              <span className="text-right">{t('gstRules:rules.currentValue')}</span>
              <span>{t('gstRules:rules.effectiveFrom')}</span>
              <span>{t('gstRules:rules.sourceNote')}</span>
              <span>{t('gstRules:rules.changedBy')}</span>
              <span className="w-32" />
            </div>
            <ul className="divide-y divide-border">
              {rules.map((rule) => {
                const open = expanded.has(rule.key);
                const help = ruleHelp(rule.key);
                const panelId = `gst-rule-history-${rule.key}`;
                const newest = [...rule.history].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
                return (
                  <li key={rule.key} data-testid={`gst-rule-${rule.key}`}>
                    <div className="grid grid-cols-1 gap-2 px-4 py-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.2fr)_auto] lg:items-center lg:gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-text">{ruleName(rule.key)}</p>
                        <p className="font-mono text-xs text-text-muted">{rule.key}</p>
                        {help ? <p className="mt-0.5 text-xs text-text-muted">{help}</p> : null}
                      </div>
                      <p className="text-lg font-semibold tabular-nums text-text lg:text-right lg:text-base">
                        {formatRuleValue(rule.key, rule.current.value, lang)}
                      </p>
                      <p className="text-sm tabular-nums text-text">{formatDate(rule.current.effectiveFrom)}</p>
                      <p className="text-sm text-text-muted">{rule.current.note}</p>
                      <div className="text-sm text-text">
                        <p>{rule.current.createdBy.name}</p>
                        <p className="text-xs text-text-muted">{formatDateTimeIst(rule.current.createdAt, lang)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 lg:w-32 lg:flex-col lg:items-stretch [&_button]:whitespace-nowrap">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-expanded={open}
                          aria-controls={panelId}
                          onClick={() => toggle(rule.key)}
                        >
                          {open ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
                          {open ? t('gstRules:rules.hideHistory') : t('gstRules:rules.showHistory')}
                        </Button>
                        {canEdit ? (
                          <Button variant="ghost" size="sm" onClick={() => setDialog({ open: true, key: rule.key })}>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            {t('gstRules:addChange')}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {open ? (
                      <div id={panelId} className="border-t border-border bg-surface-muted px-4 py-3">
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-text-muted">{t('gstRules:rules.history')}</p>
                        <ul className="flex flex-col gap-2">
                          {newest.map((row) => (
                            <li
                              key={`${row.effectiveFrom}-${row.createdAt}`}
                              className="grid grid-cols-1 gap-1 rounded-md border border-border bg-surface px-3 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.2fr)] sm:items-center sm:gap-3"
                            >
                              <span className="font-semibold tabular-nums text-text">{formatRuleValue(rule.key, row.value, lang)}</span>
                              <span className="flex items-center gap-2 tabular-nums text-text">
                                {formatDate(row.effectiveFrom)}
                                {row.effectiveFrom > today ? (
                                  <StatusChip tone="info" size="sm">
                                    {t('gstRules:rules.scheduled')}
                                  </StatusChip>
                                ) : row.effectiveFrom === rule.current.effectiveFrom ? (
                                  <StatusChip tone="success" size="sm">
                                    {t('gstRules:rules.current')}
                                  </StatusChip>
                                ) : null}
                              </span>
                              <span className="text-text-muted">{row.note}</span>
                              <span className="text-xs text-text-muted">
                                {row.createdBy.name}, {formatDateTimeIst(row.createdAt, lang)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </SectionCard>

      <SectionCard title={t('gstRules:uqc.title')} description={t('gstRules:uqc.description')} bodyClassName="p-0">
        <div className="border-b border-border p-4">
          <SearchInput value={uqcSearch} onChange={setUqcSearch} placeholder={t('gstRules:uqc.search')} aria-label={t('gstRules:uqc.search')} className="max-w-sm" />
        </div>
        <DataTable<GstUqcCode>
          tableId="platform-uqc-codes"
          columns={uqcColumns}
          data={uqcRows}
          loading={uqcQuery.isLoading}
          sort={null}
          onSortChange={() => undefined}
          getRowId={(c) => c.code}
          maxHeight="24rem"
          emptyState={<EmptyState variant="inline" icon={Ruler} title={t('gstRules:uqc.empty')} />}
        />
      </SectionCard>

      <AddGstRuleDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        initialKey={dialog.key}
        currentByKey={currentByKey}
        ruleKeys={rules.map((r) => r.key)}
        ruleName={ruleName}
      />
    </PageContainer>
  );
}
